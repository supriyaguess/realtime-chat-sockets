import http from "node:http";
import { duplicateConnection } from "./redis.js";
import { createAdapter } from "@socket.io/redis-adapter";
import { Server } from "socket.io";
import type { Redis } from "ioredis";
import { createApp } from "./app.js";
import { allowedOrigins, type Config } from "./config.js";
import { HistoryDb } from "./history/mongo.js";
import { RateLimiter } from "./rateLimit.js";
import { createQueues, type QueueOptions } from "./queues/index.js";
import { startWorkers } from "./queues/workers.js";
import { listenForSummaries } from "./summary/events.js";
import { RoomStore } from "./rooms/store.js";
import { registerSockets } from "./sockets/index.js";

// Builds the HTTP server, Socket.IO and the queues together so tests and index.ts share one setup.
export const createServer = (config: Config, redis: Redis, queueOptions: QueueOptions = {}) => {
  const store = new RoomStore(redis);
  const db = new HistoryDb(config.MONGO_URL);
  const queues = createQueues(redis, queueOptions);
  const limiter = new RateLimiter(redis, config.RATE_LIMIT_ENABLED);
  const io = new Server({ cors: { origin: allowedOrigins(config) } });
  // With the adapter, an emit on one server instance reaches sockets connected to the others
  const pub = duplicateConnection(redis);
  const sub = duplicateConnection(redis);
  io.adapter(createAdapter(pub, sub));
  const app = createApp({ config, redis, store, queues, io, limiter, db });
  const server = http.createServer(app);
  io.attach(server);
  registerSockets(io, config, store, queues, limiter);

  const summaryEvents = config.SUMMARY_ENABLED ? listenForSummaries(duplicateConnection(redis), io) : null;
  const workers = config.RUN_WORKERS ? startWorkers(redis, { io, store, db }) : null;

  const close = async () => {
    // stops accepting sockets and the HTTP server, and detaches the adapter from Redis
    await io.close();
    await summaryEvents?.close();
    await workers?.close();
    await queues.close();
    await db.close();
    // the adapter sends its unsubscribe commands without waiting, give them a moment before quitting
    await new Promise((resolve) => setTimeout(resolve, 100));
    await Promise.all([pub.quit(), sub.quit()]).catch(() => {});
  };

  return { server, io, store, queues, db, close };
};
