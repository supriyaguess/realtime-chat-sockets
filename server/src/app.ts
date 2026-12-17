import express from "express";
import cors from "cors";
import helmet from "helmet";
import type { Redis } from "ioredis";
import type { Server } from "socket.io";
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
}

export const createApp = ({ config, redis, store, queues, io }: Deps) => {
  const app = express();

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

  app.use("/rooms", createRoomRouter({ config, store, queues, io }));
  app.use(errorHandler);

  return app;
};
