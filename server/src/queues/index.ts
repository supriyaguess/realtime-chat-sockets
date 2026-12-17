import { Queue } from "bullmq";
import { duplicateConnection } from "../redis.js";
import type { Redis } from "ioredis";
import type { ChatMessage } from "../rooms/store.js";

export const HISTORY_QUEUE = "history";
export const LIFECYCLE_QUEUE = "lifecycle";
// consumed by the Python worker, so the name and job shape must match worker-py
export const SUMMARY_QUEUE = "summary";
export const SUMMARY_EVENTS_CHANNEL = "flashhuddle:summary";

export interface SummaryJob {
  roomId: string;
  requestId: string;
  expiresAt: number;
}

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
    connection: duplicateConnection(redis),
    defaultJobOptions: {
      attempts: 8,
      backoff: { type: "exponential", delay: backoffMs },
      removeOnComplete: { count: 500 },
      // failed jobs stay for a week, so they can be inspected and retried
      removeOnFail: { age: 7 * 24 * 3600 },
    },
  });
  const lifecycle = new Queue<LifecycleJob>(LIFECYCLE_QUEUE, {
    connection: duplicateConnection(redis),
    defaultJobOptions: { attempts: 3, backoff: { type: "fixed", delay: 2000 }, removeOnComplete: true, removeOnFail: { age: 24 * 3600 } },
  });

  // One try only: if it fails the person can ask again.
  const summary = new Queue<SummaryJob>(SUMMARY_QUEUE, {
    connection: duplicateConnection(redis),
    defaultJobOptions: { attempts: 1, removeOnComplete: { count: 100 }, removeOnFail: { age: 24 * 3600 } },
  });
  const requestSummary = (job: SummaryJob) => summary.add("summarize", job, { jobId: `sum_${job.roomId}_${job.requestId}` });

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
    summary,
    requestSummary,
    persistMessage,
    modifyMessage,
    scheduleLifecycle,
    cancelLifecycle,
    close: async () => {
      await Promise.all([history.close(), lifecycle.close(), summary.close()]);
    },
  };
};

export type Queues = ReturnType<typeof createQueues>;
