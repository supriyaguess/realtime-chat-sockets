import express from "express";
import cors from "cors";
import helmet from "helmet";
import type { Redis } from "ioredis";
import type { Server } from "socket.io";
import type { HistoryDb } from "./history/mongo.js";
import type { RateLimiter } from "./rateLimit.js";
import type { Queues } from "./queues/index.js";
import { allowedOrigins, type Config } from "./config.js";
import { errorHandler } from "./middleware.js";
import { createRoomRouter } from "./rooms/routes.js";
import type { RoomStore } from "./rooms/store.js";

interface Deps {
  config: Config;
  redis: Redis;
  store: RoomStore;
  queues: Queues;
  io: Server;
  limiter: RateLimiter;
  db: HistoryDb;
}

export const createApp = ({ config, redis, store, queues, io, limiter, db }: Deps) => {
  const app = express();

  // behind a proxy (Render, nginx) the real client address is in X-Forwarded-For
  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(cors({ origin: allowedOrigins(config) }));
  app.use(express.json({ limit: "100kb" }));

  // used by the host's health check and by uptime monitors
  app.get("/health", async (_req, res) => {
    // a dead connection queues commands forever, so don't wait for ever
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500));
    const redisOk = (await Promise.race([redis.ping().catch(() => null), timeout])) === "PONG";
    res.status(redisOk ? 200 : 503).json({ status: redisOk ? "ok" : "degraded", redis: redisOk ? "up" : "down" });
  });

  app.use("/rooms", createRoomRouter({ config, store, queues, io, limiter, db }));
  app.use(errorHandler);

  return app;
};
