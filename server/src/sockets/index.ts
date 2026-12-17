import type { Server, Socket } from "socket.io";
import { verifySession, type Session } from "../auth/tokens.js";
import type { Config } from "../config.js";
import { logger } from "../logger.js";
import { sendMessageSchema } from "../rooms/schemas.js";
import type { RoomStore } from "../rooms/store.js";

interface SocketData {
  session: Session;
}

const roomChannel = (roomId: string) => `room:${roomId}`;

type Ack = (response: { ok: true; id: string; ts: number } | { ok: false; code: string; message: string }) => void;

export const registerSockets = (io: Server, config: Config, store: RoomStore) => {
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
    await socket.join(channel);

    const room = await store.get(session.roomId);
    socket.emit("room:state", { room, me: { userId: session.userId, name: session.name, role: session.role }, history: await store.history(session.roomId) });
    socket.to(channel).emit("member:joined", { userId: session.userId, name: session.name, memberCount: room?.memberCount });

    socket.on("message:send", async (payload: unknown, ack?: Ack) => {
      const reply: Ack = typeof ack === "function" ? ack : () => {};

      const parsed = sendMessageSchema.safeParse(payload);
      if (!parsed.success) return reply({ ok: false, code: "INVALID_MESSAGE", message: "Message must be 1 to 2000 characters" });

      // the room may have expired while the socket was still open
      if (!(await store.get(session.roomId))) {
        reply({ ok: false, code: "ROOM_CLOSED", message: "This room has expired" });
        return socket.disconnect(true);
      }

      try {
        const { message, duplicate } = await store.addMessage(session.roomId, { userId: session.userId, name: session.name, ...parsed.data });
        // clientMsgId lets the sender match this broadcast to the message they just sent
        if (!duplicate) io.to(channel).emit("message:new", { ...message, clientMsgId: parsed.data.clientMsgId });
        reply({ ok: true, id: message.id, ts: message.ts });
      } catch (err) {
        logger.error({ err }, "failed to save message");
        reply({ ok: false, code: "SERVER_ERROR", message: "Couldn't send the message" });
      }
    });

    socket.on("disconnect", () => {
      socket.to(channel).emit("member:left", { userId: session.userId, name: session.name });
    });
  });
};
