import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Config:
    redis_url: str
    mongo_url: str
    gemini_api_key: str | None
    gemini_model: str
    # "gemini" calls Google; "fake" is only for tests and local demos
    provider: str
    queue_name: str = "summary"
    events_channel: str = "flashhuddle:summary"
    # how many of the newest messages go into one summary
    max_messages: int = 300
    max_chars: int = 12_000


def load() -> Config:
    return Config(
        redis_url=os.environ.get("REDIS_URL", "redis://localhost:6379"),
        mongo_url=os.environ.get("MONGO_URL", "mongodb://localhost:27017/flashhuddle"),
        gemini_api_key=os.environ.get("GEMINI_API_KEY") or None,
        gemini_model=os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite"),
        provider=os.environ.get("SUMMARY_PROVIDER", "gemini"),
    )
