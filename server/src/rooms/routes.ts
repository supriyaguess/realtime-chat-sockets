import { Router } from "express";
import type { Config } from "../config.js";
import { signSession, verifySession } from "../auth/tokens.js";
import { HttpError, validateBody } from "../middleware.js";
import { createRoomSchema, joinRoomSchema } from "./schemas.js";
import type { RoomStore } from "./store.js";

const JOIN_ERRORS = {
  not_found: new HttpError(404, "This room doesn't exist or has expired", "ROOM_NOT_FOUND"),
  locked: new HttpError(403, "The host has locked this room", "ROOM_LOCKED"),
  full: new HttpError(409, "This room is full", "ROOM_FULL"),
  name_taken: new HttpError(409, "That name is already used in this room", "NAME_TAKEN"),
  bad_password: new HttpError(401, "Wrong room password", "BAD_PASSWORD"),
} as const;

export const createRoomRouter = (config: Config, store: RoomStore) => {
  const router = Router();

  router.post("/", validateBody(createRoomSchema), async (req, res) => {
    const { id, creatorToken, expiresAt } = await store.create(req.body);
    res.status(201).json({ roomId: id, path: `/r/${id}`, creatorToken, expiresAt });
  });

  router.get("/:id", async (req, res) => {
    const room = await store.get(String(req.params.id));
    if (!room) throw JOIN_ERRORS.not_found;
    res.json(room);
  });

  router.post("/:id/join", validateBody(joinRoomSchema), async (req, res) => {
    const roomId = String(req.params.id);

    // A returning visitor sends their old token so they keep the same identity.
    const header = req.headers.authorization;
    const previous = header?.startsWith("Bearer ") ? verifySession(config.JWT_SECRET, header.slice(7)) : null;
    const existingUserId = previous && previous.roomId === roomId ? previous.userId : undefined;

    const result = await store.join(roomId, { ...req.body, existingUserId });
    if (!result.ok) throw JOIN_ERRORS[result.reason];

    const token = signSession(config.JWT_SECRET, { userId: result.userId, name: result.name, roomId, role: result.role }, result.expiresAt);
    res.json({ token, userId: result.userId, name: result.name, role: result.role, expiresAt: result.expiresAt });
  });

  return router;
};
