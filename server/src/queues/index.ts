import { Queue } from "bullmq";
import type { Redis } from "ioredis";
import type { ChatMessage } from "../rooms/store.js";

export const HISTORY_QUEUE = "history";
export const LIFECYCLE_QUEUE = "lifecycle";

export interface PersistJob {
  roomId: string;
  message: ChatMessage;
  expiresAt: number;
}

// Edit or delete of a message that may already be saved.
export interface ModifyJob {
  roomId: string;
  msgId: string;
  text?: string;
  deleted?: boolean;
  expiresAt: number;
}

export type LifecycleJob =
  | { kind: "warn"; roomId: string; expiresAt: number; minutesLeft: number }
  | { kind: "expire"; roomId: string; expiresAt: number };

export interface QueueOptions {
  // first retry delay; doubles on every further attempt
  backoffMs?: number;
}

export const createQueues = (redis: Redis, { backoffMs = 1000 }: QueueOptions = {}) => {
  // BullMQ keeps blocking connections, so each queue gets its own
  const history = new Queue<PersistJob | ModifyJob>(HISTORY_QUEUE, {
    connection: redis.duplicate(),
    defaultJobOptions: {
      attempts: 8,
      backoff: { type: "exponential", delay: backoffMs },
      removeOnComplete: { count: 500 },
      // failed jobs stay for a week, so they can be inspected and retried
      removeOnFail: { age: 7 * 24 * 3600 },
    },
  });
  const lifecycle = new Queue<LifecycleJob>(LIFECYCLE_QUEUE, {
    connection: redis.duplicate(),
    defaultJobOptions: { attempts: 3, backoff: { type: "fixed", delay: 2000 }, removeOnComplete: true, removeOnFail: { age: 24 * 3600 } },
  });

  // BullMQ ids may not contain ":" and must be unique per message
  const persistMessage = (job: PersistJob) => history.add("persist", job, { jobId: `${job.roomId}_${job.message.id}` });

  // no job id: every edit is its own change and they must run in order
  const modifyMessage = (job: ModifyJob) => history.add("modify", job);

  const WARN_AT_MINUTES = [5, 1];
  const lifecycleIds = (roomId: string, expiresAt: number) => [
    `expire_${roomId}_${expiresAt}`,
    ...WARN_AT_MINUTES.map((m) => `warn${m}_${roomId}_${expiresAt}`),
  ];

  // Delayed jobs fire at the right moment even if the server restarts in between.
  const scheduleLifecycle = async (roomId: string, expiresAt: number) => {
    const now = Date.now();
    for (const minutes of WARN_AT_MINUTES) {
      const delay = expiresAt - minutes * 60_000 - now;
      if (delay > 0) await lifecycle.add("warn", { kind: "warn", roomId, expiresAt, minutesLeft: minutes }, { delay, jobId: `warn${minutes}_${roomId}_${expiresAt}` });
    }
    await lifecycle.add("expire", { kind: "expire", roomId, expiresAt }, { delay: Math.max(0, expiresAt - now), jobId: `expire_${roomId}_${expiresAt}` });
  };

  const cancelLifecycle = async (roomId: string, expiresAt: number) => {
    await Promise.all(lifecycleIds(roomId, expiresAt).map((id) => lifecycle.remove(id).catch(() => 0)));
  };

  return {
    history,
    lifecycle,
    persistMessage,
    modifyMessage,
    scheduleLifecycle,
    cancelLifecycle,
    close: async () => {
      await Promise.all([history.close(), lifecycle.close()]);
    },
  };
};

export type Queues = ReturnType<typeof createQueues>;
