import type { Redis } from "ioredis";
import type { Server } from "socket.io";
import { logger } from "../logger.js";
import { SUMMARY_EVENTS_CHANNEL } from "../queues/index.js";
import { roomChannel } from "../queues/workers.js";

interface SummaryEvent {
  type: "ready" | "failed";
  roomId: string;
  requestId: string;
  [key: string]: unknown;
}

// The Python worker announces results on a Redis channel. Every server instance hears
// it and tells only its own sockets (io.local), so nobody gets the message twice.
export const listenForSummaries = (subscriber: Redis, io: Server) => {
  subscriber.subscribe(SUMMARY_EVENTS_CHANNEL).catch((err) => logger.warn({ err: err.message }, "couldn't subscribe to summary events"));
  subscriber.on("message", (_channel, raw) => {
    try {
      const { type, roomId, ...rest } = JSON.parse(raw) as SummaryEvent;
      io.local.to(roomChannel(roomId)).emit(type === "ready" ? "summary:ready" : "summary:failed", rest);
    } catch (err) {
      logger.warn({ err }, "ignored a malformed summary event");
    }
  });
  return { close: async () => { await subscriber.quit().catch(() => {}); } };
};
