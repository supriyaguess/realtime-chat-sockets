import asyncio
import logging
import signal

from bullmq import Worker
from pymongo import MongoClient
from redis.asyncio import Redis

from . import config as config_module
from .processor import make_processor
from .summarizer import create

log = logging.getLogger("worker")


async def run() -> None:
    config = config_module.load()
    summarizer = create(config)
    mongo = MongoClient(config.mongo_url)
    db = mongo.get_default_database()
    redis = Redis.from_url(config.redis_url)

    # keep summaries and messages as long as the Node side does
    db.summaries.create_index("expireAt", expireAfterSeconds=0)
    db.summaries.create_index([("roomId", 1), ("createdAt", -1)])

    processor = make_processor(config, summarizer, db.messages, db.summaries, redis)
    worker = Worker(config.queue_name, processor, {"connection": config.redis_url, "concurrency": 2})
    log.info("summary worker ready (provider=%s)", config.provider)

    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, stop.set)
    await stop.wait()

    await worker.close()
    await redis.aclose()
    mongo.close()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    asyncio.run(run())
