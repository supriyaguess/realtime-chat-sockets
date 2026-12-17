import { Redis } from "ioredis";
import { logger } from "./logger.js";

export const createRedis = (url: string): Redis => {
  const redis = new Redis(url, { maxRetriesPerRequest: null, lazyConnect: true });
  redis.on("error", (err) => logger.warn({ err: err.message }, "redis error"));
  return redis;
};

// BullMQ and the Socket.IO adapter each need their own connection. A copy without
// an error listener would print "unhandled error" whenever Redis blips.
export const duplicateConnection = (redis: Redis): Redis => {
  const copy = redis.duplicate();
  copy.on("error", (err) => logger.warn({ err: err.message }, "redis error"));
  return copy;
};
