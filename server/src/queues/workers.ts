import { Worker } from "bullmq";
import { duplicateConnection } from "../redis.js";
import type { Redis } from "ioredis";
import type { Server } from "socket.io";
import type { HistoryDb } from "../history/mongo.js";
import { RETENTION_AFTER_EXPIRY_MS } from "../history/mongo.js";
import { logger } from "../logger.js";
import type { RoomStore } from "../rooms/store.js";
import { HISTORY_QUEUE, LIFECYCLE_QUEUE, type LifecycleJob, type ModifyJob, type PersistJob } from "./index.js";

export const roomChannel = (roomId: string) => `room:${roomId}`;

// Writes a message to MongoDB. Throwing makes BullMQ retry with backoff.
export const persistMessage = (db: Pick<HistoryDb, "save">) => async (job: PersistJob) => {
  await db.save({
    ...job.message,
    roomId: job.roomId,
    expireAt: new Date(job.expiresAt + RETENTION_AFTER_EXPIRY_MS),
  });
};

export const modifyMessage = (db: Pick<HistoryDb, "modify">) => async (job: ModifyJob) => {
  await db.modify(job.roomId, job.msgId, { text: job.text, deleted: job.deleted });
};

// Handles the timed jobs of a room: warnings and the final close.
export const handleLifecycle = (io: Server, store: RoomStore) => async (job: LifecycleJob) => {
  const room = await store.get(job.roomId);

  // the room was extended after this job was scheduled, a newer job will fire instead
  if (room && room.expiresAt !== job.expiresAt) return "stale";

  if (job.kind === "warn") {
    if (room) io.to(roomChannel(job.roomId)).emit("room:warning", { minutesLeft: job.minutesLeft, expiresAt: job.expiresAt });
    return "warned";
  }

  io.to(roomChannel(job.roomId)).emit("room:closed", { roomId: job.roomId });
  io.in(roomChannel(job.roomId)).disconnectSockets(true);
  await store.destroy(job.roomId);
  return "closed";
};

export const startWorkers = (redis: Redis, deps: { io: Server; store: RoomStore; db: HistoryDb }) => {
  const history = new Worker<PersistJob | ModifyJob>(HISTORY_QUEUE, (job) => (job.name === "modify" ? modifyMessage(deps.db)(job.data as ModifyJob) : persistMessage(deps.db)(job.data as PersistJob)), {
    connection: duplicateConnection(redis),
    concurrency: 5,
  });
  const lifecycle = new Worker<LifecycleJob>(LIFECYCLE_QUEUE, (job) => handleLifecycle(deps.io, deps.store)(job.data), {
    connection: duplicateConnection(redis),
    concurrency: 5,
  });

  for (const worker of [history, lifecycle]) {
    worker.on("failed", (job, err) => logger.warn({ queue: worker.name, job: job?.id, attempt: job?.attemptsMade, err: err.message }, "job failed"));
    worker.on("error", (err) => logger.warn({ queue: worker.name, err: err.message }, "worker error"));
  }

  return { close: async () => { await Promise.all([history.close(), lifecycle.close()]); } };
};
