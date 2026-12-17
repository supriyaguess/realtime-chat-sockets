import { Router, type Request } from "express";
import type { Server } from "socket.io";
import type { Config } from "../config.js";
import { signSession, verifySession } from "../auth/tokens.js";
import { HttpError, validateBody } from "../middleware.js";
import { nanoid } from "nanoid";
import { buildTranscript, mergeHistory } from "../history/transcript.js";
import type { HistoryDb } from "../history/mongo.js";
import { logger } from "../logger.js";
import type { RateLimiter } from "../rateLimit.js";
import type { Queues } from "../queues/index.js";
import { roomChannel } from "../queues/workers.js";
import { createRoomSchema, extendRoomSchema, joinRoomSchema, MAX_ROOM_MINUTES } from "./schemas.js";
import type { RoomStore } from "./store.js";

const JOIN_ERRORS = {
  not_found: new HttpError(404, "This room doesn't exist or has expired", "ROOM_NOT_FOUND"),
  locked: new HttpError(403, "The host has locked this room", "ROOM_LOCKED"),
  full: new HttpError(409, "This room is full", "ROOM_FULL"),
  name_taken: new HttpError(409, "That name is already used in this room", "NAME_TAKEN"),
  bad_password: new HttpError(401, "Wrong room password", "BAD_PASSWORD"),
  removed: new HttpError(403, "The host removed you from this room", "REMOVED"),
} as const;

interface Deps {
  config: Config;
  store: RoomStore;
  queues: Queues;
  io: Server;
  limiter: RateLimiter;
  db: HistoryDb;
}

export const createRoomRouter = ({ config, store, queues, io, limiter, db }: Deps) => {
  const router = Router();

  router.post("/", limiter.middleware("create", config.LIMIT_CREATE_PER_HOUR, 3_600_000), validateBody(createRoomSchema), async (req, res) => {
    const { id, creatorToken, expiresAt } = await store.create(req.body);
    await queues.scheduleLifecycle(id, expiresAt);
    res.status(201).json({ roomId: id, path: `/r/${id}`, creatorToken, expiresAt });
  });

  router.get("/:id", limiter.middleware("lookup", 120, 60_000), async (req, res) => {
    const room = await store.get(String(req.params.id));
    if (!room) throw JOIN_ERRORS.not_found;
    res.json({ ...room, summaryEnabled: config.SUMMARY_ENABLED });
  });

  router.post("/:id/join", limiter.middleware("join", config.LIMIT_JOIN_PER_MINUTE, 60_000, (req) => `${req.ip}:${req.params.id}`), validateBody(joinRoomSchema), async (req, res) => {
    const roomId = String(req.params.id);

    // A returning visitor sends their old token so they keep the same identity.
    const header = req.headers.authorization;
    const previous = header?.startsWith("Bearer ") ? verifySession(config.JWT_SECRET, header.slice(7)) : null;
    const existingUserId = previous && previous.roomId === roomId ? previous.userId : undefined;

    const result = await store.join(roomId, { ...req.body, existingUserId });
    if (!result.ok) throw JOIN_ERRORS[result.reason];

    // tell the people already in the room about a new member (a returning one isn't news)
    if (result.isNew) {
      const room = await store.get(roomId);
      io.to(roomChannel(roomId)).emit("member:joined", { userId: result.userId, name: result.name, memberCount: room?.memberCount });
    }

    const token = signSession(config.JWT_SECRET, { userId: result.userId, name: result.name, roomId, role: result.role }, Date.now() + MAX_ROOM_MINUTES * 60_000);
    res.json({ token, userId: result.userId, name: result.name, role: result.role, expiresAt: result.expiresAt });
  });

  // Only the creator can add time. Warnings and the close job move with the new expiry.
  router.post("/:id/extend", limiter.middleware("extend", 10, 60_000, (req) => `${req.ip}:${req.params.id}`), validateBody(extendRoomSchema), async (req, res) => {
    const roomId = String(req.params.id);
    const header = req.headers.authorization;
    const session = header?.startsWith("Bearer ") ? verifySession(config.JWT_SECRET, header.slice(7)) : null;
    if (!session || session.roomId !== roomId) throw new HttpError(401, "Join the room first", "UNAUTHORIZED");
    if (session.role !== "creator") throw new HttpError(403, "Only the host can add time", "FORBIDDEN");

    const result = await store.extend(roomId, req.body.minutes);
    if (!result.ok) {
      if (result.reason === "not_found") throw JOIN_ERRORS.not_found;
      throw new HttpError(409, "This room is already at its maximum length", "MAX_LENGTH");
    }

    await queues.cancelLifecycle(roomId, result.previous);
    await queues.scheduleLifecycle(roomId, result.expiresAt);
    io.to(roomChannel(roomId)).emit("room:extended", { expiresAt: result.expiresAt });
    res.json({ expiresAt: result.expiresAt });
  });

  // Routes below are for people who are in the room.
  const memberOf = async (req: Request, roomId: string) => {
    const header = req.headers.authorization;
    const session = header?.startsWith("Bearer ") ? verifySession(config.JWT_SECRET, header.slice(7)) : null;
    if (!session || session.roomId !== roomId || !(await store.isMember(roomId, session.userId))) throw new HttpError(401, "Join the room first", "UNAUTHORIZED");
    const room = await store.get(roomId);
    if (!room) throw JOIN_ERRORS.not_found;
    return { session, room };
  };

  // Asks the Python worker for an AI summary. The answer arrives as a socket event.
  router.post("/:id/summary", async (req, res) => {
    const roomId = String(req.params.id);
    if (!config.SUMMARY_ENABLED) throw new HttpError(503, "Summaries aren't switched on for this server", "SUMMARY_DISABLED");
    const { room } = await memberOf(req, roomId);

    // one request per room per minute, so nobody can run up the model bill
    const verdict = await limiter.hit(`summary:${roomId}`, 1, 60_000);
    if (!verdict.allowed) {
      res.setHeader("Retry-After", String(Math.ceil(verdict.retryAfterMs / 1000)));
      throw new HttpError(429, "A summary was just requested. Please wait a minute.", "RATE_LIMITED");
    }

    const requestId = nanoid(10);
    await queues.requestSummary({ roomId, requestId, expiresAt: room.expiresAt });
    res.status(202).json({ requestId });
  });

  router.get("/:id/summary", async (req, res) => {
    const roomId = String(req.params.id);
    await memberOf(req, roomId);
    const summary = await db.latestSummary(roomId).catch(() => null);
    if (!summary) throw new HttpError(404, "No summary yet", "NO_SUMMARY");
    res.json(summary);
  });

  // Downloads the chat as a text file: saved messages plus the newest ones still in Redis.
  router.get("/:id/export", async (req, res) => {
    const roomId = String(req.params.id);
    const { room } = await memberOf(req, roomId);
    const saved = await db.all(roomId).catch((err) => {
      logger.warn({ err: err.message }, "export: history database unavailable, using recent messages only");
      return [];
    });
    const transcript = buildTranscript(room, mergeHistory(saved, await store.history(roomId, { limit: 200 })));
    res.type("text/plain; charset=utf-8").attachment(`${room.name.replace(/[^\w.-]+/g, "_")}.txt`).send(transcript);
  });

  return router;
};
