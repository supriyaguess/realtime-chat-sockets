import { z } from "zod";
import { messageText, oneLine } from "./sanitize.js";

// Rooms can only live for one of these durations.
export const TTL_OPTIONS_MINUTES = [15, 60, 360, 1440] as const;

// A room can be extended, but never to live longer than this in total.
export const MAX_ROOM_MINUTES = 1440;
export const EXTEND_OPTIONS_MINUTES = [15, 60] as const;

const displayName = oneLine(2, 24);

export const createRoomSchema = z.object({
  name: oneLine(1, 60),
  ttlMinutes: z.coerce.number().refine((v) => (TTL_OPTIONS_MINUTES as readonly number[]).includes(v), {
    message: `ttlMinutes must be one of ${TTL_OPTIONS_MINUTES.join(", ")}`,
  }),
  maxMembers: z.coerce.number().int().min(2).max(50).default(20),
  password: z.string().min(4).max(64).optional(),
});

export const joinRoomSchema = z.object({
  name: displayName,
  password: z.string().max(64).optional(),
  creatorToken: z.string().max(100).optional(),
});

export const sendMessageSchema = z.object({
  clientMsgId: z.string().min(8).max(64),
  text: messageText(2000),
  replyTo: z.string().min(3).max(40).optional(),
});

export const editMessageSchema = z.object({
  id: z.string().min(3).max(40),
  text: messageText(2000),
});

export const deleteMessageSchema = z.object({ id: z.string().min(3).max(40) });

export const REACTION_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;

export const reactionSchema = z.object({
  id: z.string().min(3).max(40),
  // null removes your reaction
  emoji: z.enum(REACTION_EMOJIS).nullable(),
});

export const kickSchema = z.object({ userId: z.string().min(3).max(40) });

export const lockSchema = z.object({ locked: z.boolean() });

export const typingSchema = z.object({ typing: z.boolean() });

export const extendRoomSchema = z.object({
  minutes: z.coerce.number().refine((v) => (EXTEND_OPTIONS_MINUTES as readonly number[]).includes(v), {
    message: `minutes must be one of ${EXTEND_OPTIONS_MINUTES.join(", ")}`,
  }),
});

export type CreateRoomInput = z.infer<typeof createRoomSchema>;
export type JoinRoomInput = z.infer<typeof joinRoomSchema>;
