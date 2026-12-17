import "dotenv/config";
import { loadConfig } from "./config.js";
import { logger } from "./logger.js";
import { createRedis } from "./redis.js";
import { createServer } from "./server.js";

const config = loadConfig();
const redis = createRedis(config.REDIS_URL);
await redis.connect().catch((err) => logger.warn({ err: err.message }, "redis not reachable yet"));

const { server, io, close } = createServer(config, redis);

server.listen(config.PORT, () => logger.info(`FlashHuddle server listening on ${config.PORT}`));

// let in-flight work finish when the host stops the container
const shutdown = () => {
  logger.info("shutting down");
  io.close(() => close().finally(() => redis.quit().finally(() => process.exit(0))));
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
