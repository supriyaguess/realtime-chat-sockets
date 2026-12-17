import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import { API_URL, extendRoom, getSummary, requestSummary, type RoomInfo, type Summary } from "../lib/api";
import { newClientMsgId, type ChatMessage, type Item, type Member } from "../lib/messages";
import type { StoredSession } from "../lib/session";

export type ChatStatus = "connecting" | "connected" | "reconnecting" | "closed" | "removed" | "unauthorized" | "error";

interface RoomState {
  room: RoomInfo;
  me: { userId: string; name: string; role: "creator" | "member" };
  members: Member[];
  online: string[];
  history: ChatMessage[];
  // true after a reconnect: history then holds only the messages that were missed
  partial: boolean;
}

type Ack = { ok: true; id?: string; ts?: number } | { ok: false; code: string; message: string };

const ACK_TIMEOUT_MS = 8000;
const TYPING_SHOWN_MS = 5000;
const TYPING_IDLE_MS = 2500;

const confirmed = (message: ChatMessage): Item => ({ kind: "message", key: message.id, message, status: "sent" });

const patchMessage = (items: Item[], id: string, patch: (m: ChatMessage) => ChatMessage): Item[] =>
  items.map((i) => (i.kind === "message" && i.message.id === id ? { ...i, message: patch(i.message) } : i));

// Owns the socket for one room: connection state, messages, people and typing.
export const useChat = (roomId: string, session: StoredSession) => {
  const [status, setStatus] = useState<ChatStatus>("connecting");
  const [room, setRoom] = useState<RoomInfo | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [online, setOnline] = useState<string[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [summaryState, setSummaryState] = useState<"idle" | "working" | "failed">("idle");
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [typing, setTyping] = useState<Record<string, string>>({});
  const socketRef = useRef<Socket | null>(null);
  const meRef = useRef<RoomState["me"]>({ userId: session.userId, name: session.name, role: session.role });
  // newest message we have, so a reconnect only asks for what was missed
  const lastIdRef = useRef<string | undefined>(undefined);
  const typingTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const typingSent = useRef(false);
  const typingIdle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const socket = io(API_URL, {
      auth: (cb) => cb({ token: session.token, lastId: lastIdRef.current }),
      transports: ["websocket", "polling"],
    });
    socketRef.current = socket;

    const addSystem = (text: string) =>
      setItems((prev) => [...prev, { kind: "system", key: `sys-${Date.now()}-${Math.random()}`, text, ts: Date.now() }]);

    const stopTyping = (userId: string) => {
      clearTimeout(typingTimers.current.get(userId));
      typingTimers.current.delete(userId);
      setTyping((t) => {
        const { [userId]: _gone, ...rest } = t;
        return rest;
      });
    };

    socket.on("connect", () => setStatus("connected"));
    socket.on("disconnect", (reason) => {
      // the server closes the socket itself when the room has expired
      if (reason !== "io client disconnect") setStatus((s) => (s === "closed" || s === "removed" ? s : "reconnecting"));
    });
    socket.on("connect_error", (err) => {
      if (err.message === "ROOM_CLOSED") setStatus("closed");
      else if (err.message === "UNAUTHORIZED" || err.message === "NOT_A_MEMBER") {
        socket.disconnect();
        // a removed person reconnecting lands here too, and keeps the "removed" message
        setStatus((s) => (s === "removed" ? s : "unauthorized"));
      } else setStatus((s) => (s === "connecting" ? "connecting" : "reconnecting"));
    });

    socket.on("room:state", (state: RoomState) => {
      meRef.current = state.me;
      setRoom(state.room);
      setMembers(state.members);
      setOnline(state.online);
      const newest = state.history[state.history.length - 1];
      if (newest) lastIdRef.current = newest.id;
      setItems((prev) => {
        // keep messages that are still waiting to be sent
        const known = new Set(state.history.map((m) => m.id));
        const waiting = prev.filter((i) => i.kind === "message" && i.status !== "sent" && !known.has(i.message.id));
        if (state.partial) {
          const have = new Set(prev.flatMap((i) => (i.kind === "message" ? [i.message.id] : [])));
          const missed = state.history.filter((m) => !have.has(m.id)).map(confirmed);
          return [...prev, ...missed].sort(byTime);
        }
        return [...state.history.map(confirmed), ...waiting];
      });
    });

    socket.on("message:new", (incoming: ChatMessage & { clientMsgId?: string }) => {
      const { clientMsgId, ...message } = incoming;
      lastIdRef.current = message.id;
      stopTyping(message.userId);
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

    socket.on("message:updated", ({ id, text }: { id: string; text: string }) => setItems((prev) => patchMessage(prev, id, (m) => ({ ...m, text, edited: true }))));
    socket.on("message:deleted", ({ id }: { id: string }) => setItems((prev) => patchMessage(prev, id, (m) => ({ ...m, text: "", deleted: true, reactions: undefined, replyTo: undefined }))));
    socket.on("reaction:updated", ({ id, reactions }: { id: string; reactions: Record<string, string[]> }) =>
      setItems((prev) => patchMessage(prev, id, (m) => ({ ...m, reactions }))));

    socket.on("presence:update", ({ userId, online: isOnline }: { userId: string; online: boolean }) =>
      setOnline((prev) => (isOnline ? [...new Set([...prev, userId])] : prev.filter((id) => id !== userId))));

    socket.on("typing", ({ userId, name, typing: isTyping }: { userId: string; name: string; typing: boolean }) => {
      if (!isTyping) return stopTyping(userId);
      setTyping((t) => ({ ...t, [userId]: name }));
      clearTimeout(typingTimers.current.get(userId));
      typingTimers.current.set(userId, setTimeout(() => stopTyping(userId), TYPING_SHOWN_MS));
    });

    socket.on("member:joined", ({ userId, name, memberCount }: { userId: string; name: string; memberCount?: number }) => {
      if (memberCount !== undefined) setRoom((r) => (r ? { ...r, memberCount } : r));
      setMembers((prev) => (prev.some((m) => m.userId === userId) ? prev : [...prev, { userId, name, role: "member" }]));
      addSystem(`${name} joined`);
    });
    socket.on("room:warning", ({ minutesLeft }: { minutesLeft: number }) =>
      addSystem(`This room closes in ${minutesLeft} ${minutesLeft === 1 ? "minute" : "minutes"}`));
    socket.on("room:extended", ({ expiresAt }: { expiresAt: number }) => {
      setRoom((r) => (r ? { ...r, expiresAt } : r));
      addSystem("The host added more time");
    });
    socket.on("summary:ready", (s: Summary) => {
      setSummary(s);
      setSummaryState("idle");
    });
    socket.on("summary:failed", ({ reason }: { reason?: string }) => {
      setSummaryError(reason ?? "The summary couldn't be made");
      setSummaryState("failed");
    });
    socket.on("room:closed", () => setStatus("closed"));
    socket.on("removed", () => setStatus("removed"));
    socket.on("member:removed", ({ userId, name, memberCount }: { userId: string; name: string; memberCount?: number }) => {
      if (memberCount !== undefined) setRoom((r) => (r ? { ...r, memberCount } : r));
      setMembers((prev) => prev.filter((m) => m.userId !== userId));
      setOnline((prev) => prev.filter((id) => id !== userId));
      addSystem(`${name} was removed by the host`);
    });
    socket.on("room:locked", ({ locked }: { locked: boolean }) => {
      setRoom((r) => (r ? { ...r, locked } : r));
      addSystem(locked ? "The host locked the room" : "The host unlocked the room");
    });

    const timers = typingTimers.current;
    return () => {
      timers.forEach(clearTimeout);
      timers.clear();
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [roomId, session.token]);

  // Sends an event and calls back with the server's answer (or a timeout error).
  const request = useCallback(
    (event: string, payload: unknown) =>
      new Promise<Ack>((resolve) => {
        const socket = socketRef.current;
        if (!socket) return resolve({ ok: false, code: "OFFLINE", message: "Not connected" });
        socket.timeout(ACK_TIMEOUT_MS).emit(event, payload, (err: Error | null, ack?: Ack) =>
          resolve(err || !ack ? { ok: false, code: "TIMEOUT", message: "No answer from the server" } : ack),
        );
      }),
    [],
  );

  const emitMessage = useCallback(
    async (clientMsgId: string, text: string, replyTo?: string) => {
      const ack = await request("message:send", { clientMsgId, text, ...(replyTo && { replyTo }) });
      if (!ack.ok) {
        if (ack.code === "ROOM_CLOSED") setStatus("closed");
        setItems((prev) => prev.map((i) => (i.kind === "message" && i.clientMsgId === clientMsgId && i.status === "sending" ? { ...i, status: "failed" } : i)));
        return;
      }
      // the broadcast usually arrives first; if not, this swaps in the real id
      setItems((prev) =>
        prev.map((i) =>
          i.kind === "message" && i.clientMsgId === clientMsgId && ack.id
            ? { ...i, key: ack.id, status: "sent", message: { ...i.message, id: ack.id, ts: ack.ts ?? i.message.ts } }
            : i,
        ),
      );
    },
    [request],
  );

  const stopTypingSignal = useCallback(() => {
    clearTimeout(typingIdle.current);
    if (typingSent.current) socketRef.current?.emit("typing", { typing: false });
    typingSent.current = false;
  }, []);

  const send = useCallback(
    (text: string, replyTo?: ChatMessage) => {
      const clean = text.trim();
      if (!clean) return;
      stopTypingSignal();
      const clientMsgId = newClientMsgId();
      const me = meRef.current;
      const message: ChatMessage = {
        id: `pending-${clientMsgId}`, userId: me.userId, name: me.name, text: clean, ts: Date.now(),
        ...(replyTo && { replyTo: { id: replyTo.id, name: replyTo.name, text: replyTo.text.slice(0, 120) } }),
      };
      setItems((prev) => [...prev, { kind: "message", key: message.id, message, status: "sending", clientMsgId }]);
      void emitMessage(clientMsgId, clean, replyTo?.id);
    },
    [emitMessage, stopTypingSignal],
  );

  // sending again with the same id is safe: the server ignores duplicates
  const retry = useCallback(
    (clientMsgId: string) => {
      const item = items.find((i) => i.kind === "message" && i.clientMsgId === clientMsgId);
      if (item?.kind !== "message") return;
      setItems((prev) => prev.map((i) => (i.kind === "message" && i.clientMsgId === clientMsgId ? { ...i, status: "sending" } : i)));
      void emitMessage(clientMsgId, item.message.text, item.message.replyTo?.id);
    },
    [emitMessage, items],
  );

  const edit = useCallback((id: string, text: string) => request("message:edit", { id, text: text.trim() }), [request]);
  const remove = useCallback((id: string) => request("message:delete", { id }), [request]);
  const kick = useCallback((userId: string) => request("member:kick", { userId }), [request]);
  const setLocked = useCallback((locked: boolean) => request("room:lock", { locked }), [request]);
  const react = useCallback((id: string, emoji: string | null) => request("reaction:set", { id, emoji }), [request]);

  // Called on every keystroke: tells others once, then again as "stopped" after a pause.
  const notifyTyping = useCallback(() => {
    if (!typingSent.current) {
      socketRef.current?.emit("typing", { typing: true });
      typingSent.current = true;
    }
    clearTimeout(typingIdle.current);
    typingIdle.current = setTimeout(stopTypingSignal, TYPING_IDLE_MS);
  }, [stopTypingSignal]);

  // Summaries are made by a separate worker; the result comes back as a socket event.
  const loadSummary = useCallback(() => {
    getSummary(roomId, session.token).then(setSummary).catch(() => {});
  }, [roomId, session.token]);

  const summarize = useCallback(async () => {
    setSummaryState("working");
    setSummaryError(null);
    try {
      await requestSummary(roomId, session.token);
    } catch (err) {
      setSummaryError(err instanceof Error ? err.message : "The summary couldn't be requested");
      setSummaryState("failed");
    }
  }, [roomId, session.token]);

  // the host can push the closing time back
  const extend = useCallback(
    async (minutes: number) => {
      const { expiresAt } = await extendRoom(roomId, minutes, session.token);
      setRoom((r) => (r ? { ...r, expiresAt } : r));
    },
    [roomId, session.token],
  );

  return { status, room, items, members, online, typing, me: meRef.current, send, retry, edit, remove, react, kick, setLocked, notifyTyping, extend, summary, summaryState, summaryError, summarize, loadSummary };
};

const byTime = (a: Item, b: Item) => timeOf(a) - timeOf(b);
const timeOf = (i: Item) => (i.kind === "message" ? i.message.ts : i.ts);
