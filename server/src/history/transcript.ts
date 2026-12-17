import type { ChatMessage } from "../rooms/store.js";

const stamp = (ts: number) => new Date(ts).toISOString().slice(0, 16).replace("T", " ");

// Plain text copy of a chat: one line per message, edits applied, deleted messages left out.
export const buildTranscript = (room: { name: string }, messages: ChatMessage[], exportedAt = Date.now()): string => {
  const shown = messages.filter((m) => !m.deleted);
  const people = [...new Set(shown.map((m) => m.name))];

  const lines = shown.map((m) => {
    const reply = m.replyTo ? ` (reply to ${m.replyTo.name})` : "";
    const edited = m.edited ? " (edited)" : "";
    // keep multi-line messages readable under their first line
    const text = m.text.replace(/\n/g, "\n    ");
    return `[${stamp(m.ts)}] ${m.name}${reply}: ${text}${edited}`;
  });

  return [
    `FlashHuddle transcript: ${room.name}`,
    `Exported ${stamp(exportedAt)} UTC`,
    `People: ${people.join(", ") || "nobody yet"}`,
    `Messages: ${shown.length}`,
    "",
    ...lines,
    "",
  ].join("\n");
};

// Joins the saved copy with the newest messages still in Redis. Redis wins, since
// it has the latest edits and the messages the queue hasn't written yet.
export const mergeHistory = (saved: ChatMessage[], recent: ChatMessage[]): ChatMessage[] => {
  const byId = new Map(saved.map((m) => [m.id, m]));
  for (const m of recent) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.ts - b.ts);
};
