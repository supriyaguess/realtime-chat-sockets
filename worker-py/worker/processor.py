import asyncio
import json
import time
from datetime import datetime, timedelta, timezone

from pymongo.collection import Collection
from redis.asyncio import Redis

from .config import Config
from .prompt import build_prompt, restore_names
from .summarizer import Summarizer

# summaries are kept as long as the chat messages are
RETENTION_AFTER_EXPIRY = timedelta(minutes=15)


def make_processor(config: Config, summarizer: Summarizer, messages: Collection, summaries: Collection, redis: Redis):
    """Returns the function BullMQ calls for every summary job."""

    async def publish(event: dict) -> None:
        await redis.publish(config.events_channel, json.dumps(event))

    async def process(job, _token=None):
        data = job.data
        room_id, request_id = data["roomId"], data["requestId"]
        try:
            # pymongo and the Gemini SDK block, so they run in a thread
            rows = await asyncio.to_thread(
                lambda: list(messages.find({"roomId": room_id}, {"_id": 0}).sort("ts", 1))
            )
            prompt = build_prompt(rows, config.max_messages, config.max_chars)
            if prompt.message_count < 3:
                text, count = "There isn't enough in the chat to summarise yet.", prompt.message_count
            else:
                raw = await asyncio.to_thread(summarizer.summarize, prompt.text)
                text, count = restore_names(raw, prompt.labels), prompt.message_count

            doc = {
                "roomId": room_id,
                "requestId": request_id,
                "text": text,
                "messageCount": count,
                "createdAt": int(time.time() * 1000),
                "expireAt": datetime.fromtimestamp(data["expiresAt"] / 1000, tz=timezone.utc) + RETENTION_AFTER_EXPIRY,
            }
            await asyncio.to_thread(
                lambda: summaries.update_one({"roomId": room_id, "requestId": request_id}, {"$set": doc}, upsert=True)
            )
            await publish({"type": "ready", "roomId": room_id, "requestId": request_id, "text": text, "messageCount": count, "createdAt": doc["createdAt"]})
            return {"messageCount": count}
        except Exception as err:  # tell the room, then let BullMQ record the failure
            await publish({"type": "failed", "roomId": room_id, "requestId": request_id, "reason": str(err)[:200]})
            raise

    return process
