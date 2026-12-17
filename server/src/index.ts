import "dotenv/config";
import http from "node:http";
import { Server } from "socket.io";
import { createApp } from "./app.js";
import { allowedOrigins, loadConfig } from "./config.js";
import { logger } from "./logger.js";
import { createRedis } from "./redis.js";

const config = loadConfig();
const redis = createRedis(config.REDIS_URL);
await redis.connect().catch((err) => logger.warn({ err: err.message }, "redis not reachable yet"));

const app = createApp({ config, redis });
const server = http.createServer(app);
export const io = new Server(server, { cors: { origin: allowedOrigins(config) } });

server.listen(config.PORT, () => logger.info(`FlashHuddle server listening on ${config.PORT}`));

// let in-flight work finish when the host stops the container
const shutdown = () => {
  logger.info("shutting down");
  io.close(() => redis.quit().finally(() => process.exit(0)));
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
