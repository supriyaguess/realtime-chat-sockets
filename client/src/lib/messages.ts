export interface ReplyPreview {
  id: string;
  name: string;
  text: string;
}

export interface ChatMessage {
  id: string;
  userId: string;
  name: string;
  text: string;
  ts: number;
  replyTo?: ReplyPreview;
  edited?: boolean;
  deleted?: boolean;
  // emoji -> ids of the people who used it
  reactions?: Record<string, string[]>;
}

export interface Member {
  userId: string;
  name: string;
  role: "creator" | "member";
}

// Must match the list the server accepts.
export const REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"] as const;

// A message as shown in the list: real ones from the server, system notes, and
// the ones the user just sent that haven't been confirmed yet.
export type Item =
  | { kind: "message"; key: string; message: ChatMessage; status: "sent" | "sending" | "failed"; clientMsgId?: string }
  | { kind: "system"; key: string; text: string; ts: number };

export interface Row {
  item: Item;
  // first message of a run from the same person (show the name)
  startsGroup: boolean;
}

const GROUP_GAP_MS = 2 * 60_000;

// Marks where a new "run" of messages from one person starts, so the list can
// show the sender's name once instead of on every bubble.
export const toRows = (items: Item[]): Row[] => {
  let previous: Item | undefined;
  return items.map((item) => {
    let startsGroup = true;
    if (item.kind === "message" && previous?.kind === "message") {
      startsGroup = previous.message.userId !== item.message.userId || item.message.ts - previous.message.ts > GROUP_GAP_MS;
    }
    previous = item;
    return { item, startsGroup };
  });
};

// The same person always gets the same name hue. Lightness is set in CSS per theme.
export const hueFor = (userId: string): number => {
  let hash = 0;
  for (const ch of userId) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return (hash % 12) * 30;
};

export const newClientMsgId = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
