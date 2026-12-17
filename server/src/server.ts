import http from "node:http";
import { Server } from "socket.io";
import type { Redis } from "ioredis";
import { createApp } from "./app.js";
import { allowedOrigins, type Config } from "./config.js";
import { HistoryDb } from "./history/mongo.js";
import { RateLimiter } from "./rateLimit.js";
import { createQueues, type QueueOptions } from "./queues/index.js";
import { startWorkers } from "./queues/workers.js";
import { RoomStore } from "./rooms/store.js";
import { registerSockets } from "./sockets/index.js";

// Builds the HTTP server, Socket.IO and the queues together so tests and index.ts share one setup.
export const createServer = (config: Config, redis: Redis, queueOptions: QueueOptions = {}) => {
  const store = new RoomStore(redis);
  const db = new HistoryDb(config.MONGO_URL);
  const queues = createQueues(redis, queueOptions);
  const limiter = new RateLimiter(redis, config.RATE_LIMIT_ENABLED);
  const io = new Server({ cors: { origin: allowedOrigins(config) } });
  const app = createApp({ config, redis, store, queues, io, limiter });
  const server = http.createServer(app);
  io.attach(server);
  registerSockets(io, config, store, queues, limiter);

  const workers = config.RUN_WORKERS ? startWorkers(redis, { io, store, db }) : null;

  const close = async () => {
    await workers?.close();
    await queues.close();
    await db.close();
  };

  return { server, io, store, queues, db, close };
};
