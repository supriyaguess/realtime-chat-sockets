from typing import Protocol

from .config import Config
from .prompt import SYSTEM_PROMPT


class Summarizer(Protocol):
    def summarize(self, transcript: str) -> str: ...


class GeminiSummarizer:
    def __init__(self, api_key: str, model: str):
        # imported here so tests and the fake provider don't need the SDK to be configured
        from google import genai

        self._client = genai.Client(api_key=api_key)
        self._model = model

    def summarize(self, transcript: str) -> str:
        from google.genai import types

        response = self._client.models.generate_content(
            model=self._model,
            contents=transcript,
            config=types.GenerateContentConfig(system_instruction=SYSTEM_PROMPT, temperature=0.3, max_output_tokens=600),
        )
        text = (response.text or "").strip()
        if not text:
            raise RuntimeError("The model returned an empty summary")
        return text


class FakeSummarizer:
    """Deterministic stand-in: lists who spoke. Used in tests and for trying the flow without a key."""

    def summarize(self, transcript: str) -> str:
        lines = [line for line in transcript.splitlines()[1:] if line]
        speakers = sorted({line.split(":", 1)[0] for line in lines})
        return f"- {len(lines)} messages from {', '.join(speakers)}"


def create(config: Config) -> Summarizer:
    if config.provider == "fake":
        return FakeSummarizer()
    if not config.gemini_api_key:
        raise RuntimeError("GEMINI_API_KEY is not set")
    return GeminiSummarizer(config.gemini_api_key, config.gemini_model)
