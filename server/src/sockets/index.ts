import type { Server, Socket } from "socket.io";
import type { ZodType } from "zod";
import { verifySession, type Session } from "../auth/tokens.js";
import type { Config } from "../config.js";
import { logger } from "../logger.js";
import type { Queues } from "../queues/index.js";
import { roomChannel } from "../queues/workers.js";
import { deleteMessageSchema, editMessageSchema, reactionSchema, sendMessageSchema, typingSchema } from "../rooms/schemas.js";
import type { RoomStore } from "../rooms/store.js";

interface SocketData {
  session: Session;
}

type Ack = (response: { ok: true; [key: string]: unknown } | { ok: false; code: string; message: string }) => void;

const fail = (code: string, message: string) => ({ ok: false as const, code, message });

export const registerSockets = (io: Server, config: Config, store: RoomStore, queues: Queues) => {
  // Every connection must carry a session token for a room that is still open.
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    const session = typeof token === "string" ? verifySession(config.JWT_SECRET, token) : null;
    if (!session) return next(new Error("UNAUTHORIZED"));

    const room = await store.get(session.roomId);
    if (!room) return next(new Error("ROOM_CLOSED"));
    if (!(await store.isMember(session.roomId, session.userId))) return next(new Error("NOT_A_MEMBER"));

    (socket.data as SocketData).session = session;
    next();
  });

  io.on("connection", async (socket: Socket) => {
    const { session } = socket.data as SocketData;
    const channel = roomChannel(session.roomId);
    const lastId = typeof socket.handshake.auth?.lastId === "string" ? socket.handshake.auth.lastId : undefined;

    // Runs a handler for one event: checks the payload, the room and replies with an ack.
    const on = <T>(event: string, schema: ZodType<T>, handler: (data: T, roomExpiresAt: number) => Promise<Record<string, unknown>>) => {
      socket.on(event, async (payload: unknown, ack?: Ack) => {
        const reply: Ack = typeof ack === "function" ? ack : () => {};
        const parsed = schema.safeParse(payload);
        if (!parsed.success) return reply(fail("INVALID_PAYLOAD", "That request isn't valid"));

        // the room may have expired while the socket was still open
        const room = await store.get(session.roomId);
        if (!room) {
          reply(fail("ROOM_CLOSED", "This room has expired"));
          return socket.disconnect(true);
        }
        try {
          reply({ ok: true, ...(await handler(parsed.data, room.expiresAt)) });
        } catch (err) {
          if (err instanceof Rejection) return reply(fail(err.code, err.message));
          logger.error({ err, event }, "socket handler failed");
          reply(fail("SERVER_ERROR", "Something went wrong, please try again"));
        }
      });
    };

    // listeners are attached before any await, so an early event from the client is never dropped
    on("message:send", sendMessageSchema, async (data, expiresAt) => {
      const { message, duplicate } = await store.addMessage(session.roomId, { userId: session.userId, name: session.name, ...data });
      if (!duplicate) {
        // history is saved by the queue worker, so sending never waits on MongoDB
        await queues.persistMessage({ roomId: session.roomId, message, expiresAt }).catch((err) => logger.error({ err }, "couldn't queue message for history"));
        // clientMsgId lets the sender match this broadcast to the message they just sent
        io.to(channel).emit("message:new", { ...message, clientMsgId: data.clientMsgId });
      }
      return { id: message.id, ts: message.ts };
    });

    on("message:edit", editMessageSchema, async (data, expiresAt) => {
      const result = await store.editMessage(session.roomId, session.userId, data.id, data.text);
      if (!result.ok) throw rejection(result.reason);
      await queues.modifyMessage({ roomId: session.roomId, msgId: data.id, text: result.text, expiresAt });
      io.to(channel).emit("message:updated", { id: data.id, text: result.text, edited: true });
      return {};
    });

    on("message:delete", deleteMessageSchema, async (data, expiresAt) => {
      const result = await store.deleteMessage(session.roomId, { userId: session.userId, role: session.role }, data.id);
      if (!result.ok) throw rejection(result.reason);
      await queues.modifyMessage({ roomId: session.roomId, msgId: data.id, deleted: true, expiresAt });
      io.to(channel).emit("message:deleted", { id: data.id });
      return {};
    });

    on("reaction:set", reactionSchema, async (data) => {
      const reactions = await store.setReaction(session.roomId, session.userId, data.id, data.emoji);
      if (!reactions) throw rejection("not_found");
      io.to(channel).emit("reaction:updated", { id: data.id, reactions });
      return {};
    });

    // typing is a hint, not data: it is relayed and never stored
    let lastTypingAt = 0;
    socket.on("typing", (payload: unknown) => {
      const parsed = typingSchema.safeParse(payload);
      if (!parsed.success) return;
      const now = Date.now();
      if (parsed.data.typing && now - lastTypingAt < 800) return;
      lastTypingAt = now;
      socket.to(channel).emit("typing", { userId: session.userId, name: session.name, typing: parsed.data.typing });
    });

    socket.on("disconnect", async () => {
      const remaining = await store.disconnected(session.roomId, session.userId).catch(() => 1);
      if (remaining === 0) io.to(channel).emit("presence:update", { userId: session.userId, online: false });
    });

    await socket.join(channel);
    const opened = await store.connected(session.roomId, session.userId);
    if (opened === 1) socket.to(channel).emit("presence:update", { userId: session.userId, online: true });

    const [room, members, online, history] = await Promise.all([
      store.get(session.roomId),
      store.members(session.roomId),
      store.online(session.roomId),
      store.history(session.roomId, { afterId: lastId }),
    ]);
    socket.emit("room:state", {
      room,
      me: { userId: session.userId, name: session.name, role: session.role },
      members,
      online,
      history,
      // after a reconnect only the messages that were missed are sent
      partial: Boolean(lastId),
    });
  });
};

class Rejection extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

const rejection = (reason: "not_found" | "forbidden" | "deleted") =>
  ({
    not_found: new Rejection("NOT_FOUND", "That message no longer exists"),
    forbidden: new Rejection("FORBIDDEN", "You can only change your own messages"),
    deleted: new Rejection("DELETED", "That message was deleted"),
  })[reason];
