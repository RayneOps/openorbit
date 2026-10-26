"""The Gemini provider must never let malformed AI output through: parse → validate → one repair → fail."""

import pytest

from app.ai import gemini as gemini_module
from app.ai.gemini import GeminiProvider
from app.ai.provider import AIValidationError
from app.ai.schemas import ExtractionResult


class _Resp:
    def __init__(self, text):
        self.text = text
        self.usage_metadata = None
        self.candidates = []


class _FakeModels:
    def __init__(self, outputs):
        self.outputs = list(outputs)
        self.prompts = []

    async def generate_content(self, model, contents, config):
        self.prompts.append(contents)
        return _Resp(self.outputs.pop(0))


def _provider(outputs):
    p = GeminiProvider.__new__(GeminiProvider)
    fake = _FakeModels(outputs)
    client = type("C", (), {"aio": type("A", (), {"models": fake})()})()
    p._clients, p._next = [client], 0
    return p, fake


@pytest.fixture(autouse=True)
def _no_usage_db(monkeypatch):
    async def noop(**_):
        return None
    monkeypatch.setattr(gemini_module, "record_usage", noop)


async def test_valid_json_in_code_fence_is_parsed():
    p, _ = _provider(['```json\n{"is_opportunity": true, "title": "X Fellowship", "confidence": 0.9}\n```'])
    result = await p.generate_json("t", "sys", "prompt", ExtractionResult)
    assert result.title == "X Fellowship" and result.confidence == 0.9


async def test_invalid_output_gets_one_repair_attempt_with_errors():
    p, fake = _provider(['{"title": "missing is_opportunity"}', '{"is_opportunity": false}'])
    result = await p.generate_json("t", "sys", "prompt", ExtractionResult)
    assert result.is_opportunity is False
    assert "Validation errors" in fake.prompts[1]


async def test_persistently_malformed_output_raises():
    p, _ = _provider(["not json at all", "still not json"])
    with pytest.raises(AIValidationError):
        await p.generate_json("t", "sys", "prompt", ExtractionResult)
