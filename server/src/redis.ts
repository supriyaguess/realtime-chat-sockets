import { Redis } from "ioredis";
import { logger } from "./logger.js";

export const createRedis = (url: string): Redis => {
  const redis = new Redis(url, { maxRetriesPerRequest: null, lazyConnect: true });
  redis.on("error", (err) => logger.warn({ err: err.message }, "redis error"));
  return redis;
};
