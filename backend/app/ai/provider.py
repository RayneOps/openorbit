"""Provider-agnostic AI interface. V1 ships Gemini only; another provider is added by implementing
AIProvider and registering it in get_ai(). Callers never import a vendor SDK directly."""

from abc import ABC, abstractmethod
from typing import TypeVar

from pydantic import BaseModel

T = TypeVar("T", bound=BaseModel)


class AIError(RuntimeError):
    pass


class AIValidationError(AIError):
    """The model answered, but the answer did not match the required schema."""


class AIProvider(ABC):
    name: str

    @abstractmethod
    async def generate_json(
        self, task: str, system: str, prompt: str, schema: type[T], *, light: bool = False,
        user_id: str | None = None,
    ) -> T: ...

    @abstractmethod
    async def web_search(self, query: str, *, user_id: str | None = None) -> list[str]:
        """Return candidate URLs for a discovery query."""


_provider: AIProvider | None = None


def get_ai() -> AIProvider:
    """Returns the configured provider or raises NotConfiguredError."""
    global _provider
    if _provider is None:
        from app.ai.gemini import GeminiProvider
        from app.config import get_settings
        from app.db import NotConfiguredError

        settings = get_settings()
        if not settings.gemini_configured:
            raise NotConfiguredError("Gemini", ["GEMINI_API_KEY"])
        # One credential in V1. Additional *authorized* keys can be appended here for quota scaling.
        _provider = GeminiProvider(api_keys=[settings.gemini_api_key])
    return _provider
