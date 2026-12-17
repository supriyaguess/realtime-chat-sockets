import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { API_URL, extendRoom, type RoomInfo } from "../lib/api";
import { newClientMsgId, type ChatMessage, type Item } from "../lib/messages";
import type { StoredSession } from "../lib/session";

export type ChatStatus = "connecting" | "connected" | "reconnecting" | "closed" | "unauthorized" | "error";

interface RoomState {
  room: RoomInfo;
  me: { userId: string; name: string; role: "creator" | "member" };
  history: ChatMessage[];
}

type Ack = { ok: true; id: string; ts: number } | { ok: false; code: string; message: string };

const ACK_TIMEOUT_MS = 8000;

const confirmed = (message: ChatMessage): Item => ({ kind: "message", key: message.id, message, status: "sent" });

// Owns the socket for one room: connection state, the message list and sending.
export const useChat = (roomId: string, session: StoredSession) => {
  const [status, setStatus] = useState<ChatStatus>("connecting");
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const socketRef = useRef<Socket | null>(null);
  const meRef = useRef<RoomState["me"]>({ userId: session.userId, name: session.name, role: session.role });

  useEffect(() => {
    const socket = io(API_URL, { auth: { token: session.token }, transports: ["websocket", "polling"] });
    socketRef.current = socket;

    const addSystem = (text: string) =>
      setItems((prev) => [...prev, { kind: "system", key: `sys-${Date.now()}-${Math.random()}`, text, ts: Date.now() }]);

    socket.on("connect", () => setStatus("connected"));
    socket.on("disconnect", (reason) => {
      // the server closes the socket itself when the room has expired
      if (reason !== "io client disconnect") setStatus((s) => (s === "closed" ? s : "reconnecting"));
    });
    socket.on("connect_error", (err) => {
      if (err.message === "ROOM_CLOSED") setStatus("closed");
      else if (err.message === "UNAUTHORIZED" || err.message === "NOT_A_MEMBER") {
        socket.disconnect();
        setStatus("unauthorized");
      } else setStatus((s) => (s === "connected" ? "reconnecting" : s === "connecting" ? "connecting" : "reconnecting"));
    });

    socket.on("room:state", (state: RoomState) => {
      meRef.current = state.me;
      setRoom(state.room);
      // after a reconnect keep the messages that are still waiting to be sent
      setItems((prev) => {
        const known = new Set(state.history.map((m) => m.id));
        const waiting = prev.filter((i) => i.kind === "message" && i.status !== "sent" && !known.has(i.message.id));
        return [...state.history.map(confirmed), ...waiting];
      });
    });

    socket.on("message:new", (incoming: ChatMessage & { clientMsgId?: string }) => {
      const { clientMsgId, ...message } = incoming;
      setItems((prev) => {
        if (prev.some((i) => i.kind === "message" && i.message.id === message.id)) return prev;
        const pendingIndex = clientMsgId ? prev.findIndex((i) => i.kind === "message" && i.clientMsgId === clientMsgId) : -1;
        if (pendingIndex >= 0) {
          const next = [...prev];
          next[pendingIndex] = confirmed(message);
          return next;
        }
        return [...prev, confirmed(message)];
      });
    });

    socket.on("member:joined", ({ name, memberCount }: { name: string; memberCount?: number }) => {
      if (memberCount !== undefined) setRoom((r) => (r ? { ...r, memberCount } : r));
      addSystem(`${name} joined`);
    });
    socket.on("room:warning", ({ minutesLeft }: { minutesLeft: number }) =>
      addSystem(`This room closes in ${minutesLeft} ${minutesLeft === 1 ? "minute" : "minutes"}`));
    socket.on("room:extended", ({ expiresAt }: { expiresAt: number }) => {
      setRoom((r) => (r ? { ...r, expiresAt } : r));
      addSystem("The host added more time");
    });
    socket.on("room:closed", () => setStatus("closed"));
    socket.on("member:left", ({ name }: { name: string }) => addSystem(`${name} left`));

    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [roomId, session.token]);

  const emit = useCallback((clientMsgId: string, text: string) => {
    const socket = socketRef.current;
    if (!socket) return;

    const markFailed = () =>
      setItems((prev) => prev.map((i) => (i.kind === "message" && i.clientMsgId === clientMsgId && i.status === "sending" ? { ...i, status: "failed" } : i)));

    socket.timeout(ACK_TIMEOUT_MS).emit("message:send", { clientMsgId, text }, (err: Error | null, ack?: Ack) => {
      if (err || !ack) return markFailed();
      if (!ack.ok) {
        if (ack.code === "ROOM_CLOSED") setStatus("closed");
        return markFailed();
      }
      // the broadcast usually arrives first; if not, this swaps in the real id
      setItems((prev) =>
        prev.map((i) =>
          i.kind === "message" && i.clientMsgId === clientMsgId ? { ...i, key: ack.id, status: "sent", message: { ...i.message, id: ack.id, ts: ack.ts } } : i,
        ),
      );
    });
  }, []);

  const send = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      const clientMsgId = newClientMsgId();
      const me = meRef.current;
      const message: ChatMessage = { id: `pending-${clientMsgId}`, userId: me.userId, name: me.name, text: clean, ts: Date.now() };
      setItems((prev) => [...prev, { kind: "message", key: message.id, message, status: "sending", clientMsgId }]);
      emit(clientMsgId, clean);
    },
    [emit],
  );

  // sending again with the same id is safe: the server ignores duplicates
  const retry = useCallback(
    (clientMsgId: string) => {
      setItems((prev) => prev.map((i) => (i.kind === "message" && i.clientMsgId === clientMsgId ? { ...i, status: "sending" } : i)));
      const item = items.find((i) => i.kind === "message" && i.clientMsgId === clientMsgId);
      if (item?.kind === "message") emit(clientMsgId, item.message.text);
    },
    [emit, items],
  );

  // the host can push the closing time back
  const extend = useCallback(async (minutes: number) => {
    const { expiresAt } = await extendRoom(roomId, minutes, session.token);
    setRoom((r) => (r ? { ...r, expiresAt } : r));
  }, [roomId, session.token]);

  return { status, room, items, me: meRef.current, send, retry, extend };
};
