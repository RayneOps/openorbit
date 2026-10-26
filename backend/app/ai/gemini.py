"""Google Gemini implementation of AIProvider (google-genai SDK).

The API key lives only in server memory. It is never logged, returned, or sent to the browser.
"""

import asyncio
import json
import re
import time

from google import genai
from google.genai import types
from pydantic import ValidationError

from app.ai.provider import AIError, AIProvider, AIValidationError, T
from app.ai.usage import record_usage
from app.config import get_settings
from app.logging_utils import redact


def _strip_fences(text: str) -> str:
    text = text.strip()
    m = re.match(r"^```(?:json)?\s*(.*?)\s*```$", text, re.S)
    return m.group(1) if m else text


class GeminiProvider(AIProvider):
    name = "gemini"

    def __init__(self, api_keys: list[str]):
        if not api_keys:
            raise AIError("No Gemini credentials supplied")
        self._clients = [genai.Client(api_key=k) for k in api_keys]
        self._next = 0

    def _client(self) -> genai.Client:
        client = self._clients[self._next % len(self._clients)]
        self._next += 1
        return client

    async def _call(self, task: str, model: str, contents, config: types.GenerateContentConfig,
                    user_id: str | None):
        settings = get_settings()
        last_error: Exception | None = None
        for attempt in range(settings.gemini_max_retries):
            started = time.monotonic()
            try:
                resp = await asyncio.wait_for(
                    self._client().aio.models.generate_content(model=model, contents=contents, config=config),
                    timeout=settings.gemini_timeout_seconds,
                )
                usage = resp.usage_metadata
                await record_usage(
                    provider=self.name, model=model, task=task,
                    input_tokens=getattr(usage, "prompt_token_count", None),
                    output_tokens=getattr(usage, "candidates_token_count", None),
                    latency_ms=int((time.monotonic() - started) * 1000), success=True, user_id=user_id,
                )
                return resp
            except Exception as exc:  # noqa: BLE001
                last_error = exc
                message = redact(str(exc))
                await record_usage(
                    provider=self.name, model=model, task=task, input_tokens=None, output_tokens=None,
                    latency_ms=int((time.monotonic() - started) * 1000), success=False, error=message,
                    user_id=user_id,
                )
                retryable = isinstance(exc, asyncio.TimeoutError) or any(
                    s in message for s in ("429", "500", "503", "RESOURCE_EXHAUSTED", "UNAVAILABLE", "DEADLINE")
                )
                if not retryable or attempt == settings.gemini_max_retries - 1:
                    break
                await asyncio.sleep(2 ** attempt * 3)
        raise AIError(f"Gemini call failed for {task}: {redact(str(last_error))}")

    async def generate_json(self, task, system, prompt, schema: type[T], *, light=False, user_id=None) -> T:
        settings = get_settings()
        model = settings.gemini_model_light if light else settings.gemini_model
        schema_json = json.dumps(schema.model_json_schema(), separators=(",", ":"))
        full_prompt = (
            f"{prompt}\n\nRespond with a single JSON object that conforms to this JSON Schema. "
            f"Use null for anything the source does not state. Do not add commentary.\n{schema_json}"
        )
        config = types.GenerateContentConfig(
            system_instruction=system, response_mime_type="application/json", temperature=0.1,
        )
        resp = await self._call(task, model, full_prompt, config, user_id)
        text = _strip_fences(resp.text or "")
        try:
            return schema.model_validate_json(text)
        except ValidationError as first_error:
            # One repair attempt, telling the model exactly what was wrong.
            repair = (
                f"{full_prompt}\n\nYour previous answer was invalid:\n{text[:4000]}\n\n"
                f"Validation errors:\n{str(first_error)[:2000]}\nReturn corrected JSON only."
            )
            resp = await self._call(f"{task}:repair", model, repair, config, user_id)
            try:
                return schema.model_validate_json(_strip_fences(resp.text or ""))
            except ValidationError as exc:
                raise AIValidationError(f"{task}: malformed AI response: {str(exc)[:500]}") from None

    async def web_search(self, query: str, *, user_id=None) -> list[str]:
        """Discovery via Gemini's Google Search grounding. Returns the grounding source URLs."""
        settings = get_settings()
        config = types.GenerateContentConfig(
            tools=[types.Tool(google_search=types.GoogleSearch())], temperature=0.2,
        )
        prompt = (
            "Find current, official web pages for open opportunities (applications not yet closed) "
            f"matching: {query}. Prefer the organizer's official page over aggregator reposts. "
            "List each opportunity name with its official URL."
        )
        resp = await self._call("web_search", settings.gemini_model, prompt, config, user_id)
        urls: list[str] = []
        for cand in resp.candidates or []:
            meta = getattr(cand, "grounding_metadata", None)
            for chunk in getattr(meta, "grounding_chunks", None) or []:
                web = getattr(chunk, "web", None)
                if web and web.uri and web.uri not in urls:
                    urls.append(web.uri)
        return urls
