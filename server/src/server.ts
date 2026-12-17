import http from "node:http";
import { Server } from "socket.io";
import type { Redis } from "ioredis";
import { createApp } from "./app.js";
import { allowedOrigins, type Config } from "./config.js";
import { RoomStore } from "./rooms/store.js";
import { registerSockets } from "./sockets/index.js";

// Builds the HTTP server and Socket.IO together so tests and index.ts share one setup.
export const createServer = (config: Config, redis: Redis) => {
  const store = new RoomStore(redis);
  const app = createApp({ config, redis, store });
  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: allowedOrigins(config) } });
  registerSockets(io, config, store);
  return { server, io, store };
};
