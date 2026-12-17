import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { hueFor, REACTIONS, toRows, type ChatMessage, type Item } from "../lib/messages";
import { formatClock } from "../lib/time";
import { AlertIcon, ClockIcon, EditIcon, ReplyIcon, TrashIcon } from "./Icons";

interface Props {
  items: Item[];
  myUserId: string;
  isHost: boolean;
  onRetry: (clientMsgId: string) => void;
  onReply: (message: ChatMessage) => void;
  onEdit: (message: ChatMessage) => void;
  onDelete: (message: ChatMessage) => void;
  onReact: (message: ChatMessage, emoji: string | null) => void;
}

const NEAR_BOTTOM_PX = 120;

export const MessageList = ({ items, myUserId, isHost, onRetry, onReply, onEdit, onDelete, onReact }: Props) => {
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const [unseen, setUnseen] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const lastCount = useRef(0);

  const scrollToBottom = (smooth = false) => {
    const el = scroller.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    setUnseen(0);
  };

  // follow new messages only when the reader is already at the bottom
  useLayoutEffect(() => {
    const added = items.length - lastCount.current;
    lastCount.current = items.length;
    if (added <= 0) return;
    const last = items[items.length - 1];
    const mine = last?.kind === "message" && last.message.userId === myUserId;
    if (stickToBottom.current || mine) scrollToBottom();
    else setUnseen((n) => n + added);
  }, [items, myUserId]);

  useEffect(() => scrollToBottom(), []);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
    if (stickToBottom.current) setUnseen(0);
  };

  const rows = toRows(items);

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={scroller} onScroll={onScroll} role="log" aria-live="polite" aria-label="Messages" className="chat-bg h-full overflow-y-auto px-3 py-4 sm:px-6">
        {rows.length === 0 && (
          <p className="mx-auto mt-10 max-w-xs rounded-xl bg-white/80 px-4 py-3 text-center text-sm text-slate-600 shadow-sm dark:bg-slate-900/80 dark:text-slate-300">
            No messages yet. Say hello, and share the invite link to bring people in.
          </p>
        )}
        <div className="mx-auto flex max-w-3xl flex-col">
          {rows.map(({ item, startsGroup }) =>
            item.kind === "system" ? (
              <div key={item.key} className="my-2 self-center rounded-full bg-white/80 px-3 py-1 text-xs text-slate-600 shadow-sm dark:bg-slate-800/80 dark:text-slate-300">{item.text}</div>
            ) : (
              <Bubble
                key={item.key}
                item={item}
                mine={item.message.userId === myUserId}
                myUserId={myUserId}
                canDelete={item.message.userId === myUserId || isHost}
                startsGroup={startsGroup}
                selected={selected === item.message.id}
                onSelect={() => setSelected((s) => (s === item.message.id ? null : item.message.id))}
                onRetry={onRetry}
                onReply={() => { setSelected(null); onReply(item.message); }}
                onEdit={() => { setSelected(null); onEdit(item.message); }}
                onDelete={() => { setSelected(null); onDelete(item.message); }}
                onReact={(emoji) => { setSelected(null); onReact(item.message, emoji); }}
              />
            ),
          )}
        </div>
      </div>

      {unseen > 0 && (
        <button type="button" onClick={() => scrollToBottom(true)} className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-emerald-600 px-3.5 py-1.5 text-sm font-medium text-white shadow-lg hover:bg-emerald-700">
          {unseen} new {unseen === 1 ? "message" : "messages"} ↓
        </button>
      )}
    </div>
  );
};

interface BubbleProps {
  item: Extract<Item, { kind: "message" }>;
  mine: boolean;
  myUserId: string;
  canDelete: boolean;
  startsGroup: boolean;
  selected: boolean;
  onSelect: () => void;
  onRetry: (id: string) => void;
  onReply: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onReact: (emoji: string | null) => void;
}

const actionButton = "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-700";

const Bubble = ({ item, mine, myUserId, canDelete, startsGroup, selected, onSelect, onRetry, onReply, onEdit, onDelete, onReact }: BubbleProps) => {
  const { message, status } = item;
  const sent = status === "sent";
  const myReaction = Object.entries(message.reactions ?? {}).find(([, ids]) => ids.includes(myUserId))?.[0] ?? null;

  return (
    <div className={`flex flex-col ${mine ? "items-end" : "items-start"} ${startsGroup ? "mt-2.5" : "mt-0.5"}`}>
      <div
        onClick={() => sent && !message.deleted && onSelect()}
        className={`max-w-[85%] rounded-2xl px-3 py-1.5 shadow-sm sm:max-w-[70%] ${sent && !message.deleted ? "cursor-pointer" : ""} ${
          mine ? "rounded-br-md bg-emerald-600 text-white dark:bg-emerald-700" : "rounded-bl-md bg-white text-slate-900 dark:bg-slate-800 dark:text-slate-100"
        } ${status === "sending" ? "opacity-70" : ""}`}
      >
        {!mine && startsGroup && <p className="sender-name text-[13px] font-semibold leading-tight" style={{ "--hue": hueFor(message.userId) } as CSSProperties}>{message.name}</p>}

        {message.replyTo && (
          <div className={`mb-1 mt-0.5 rounded-lg border-l-4 px-2 py-1 text-xs ${mine ? "border-emerald-200 bg-emerald-700/50 dark:bg-emerald-800/60" : "border-emerald-500 bg-slate-100 dark:bg-slate-700/60"}`}>
            <p className="font-semibold">{message.replyTo.name}</p>
            <p className="line-clamp-2 break-words opacity-80">{message.replyTo.text}</p>
          </div>
        )}

        {/* text is rendered as a React text node, so any markup in it stays inert */}
        {message.deleted ? (
          <p className="text-[15px] italic opacity-70">This message was deleted</p>
        ) : (
          <p className="whitespace-pre-wrap break-words text-[15px] leading-snug">{message.text}</p>
        )}

        <p className={`mt-0.5 flex items-center justify-end gap-1 text-[11px] ${mine ? "text-emerald-100" : "text-slate-400"}`}>
          {message.edited && !message.deleted && <span>edited</span>}
          {status === "sending" && <ClockIcon width={11} height={11} aria-label="Sending" />}
          {status === "failed" ? (
            <button type="button" onClick={(e) => { e.stopPropagation(); item.clientMsgId && onRetry(item.clientMsgId); }} className="inline-flex items-center gap-1 font-medium text-red-100 underline">
              <AlertIcon width={11} height={11} /> Not sent. Retry
            </button>
          ) : (
            formatClock(message.ts)
          )}
        </p>
      </div>

      {message.reactions && Object.keys(message.reactions).length > 0 && (
        <div className="-mt-1.5 flex flex-wrap gap-1 px-2">
          {Object.entries(message.reactions).map(([emoji, ids]) => (
            <button
              key={emoji}
              type="button"
              onClick={() => onReact(ids.includes(myUserId) ? null : emoji)}
              aria-label={`${emoji} ${ids.length}`}
              className={`rounded-full border px-1.5 py-0.5 text-xs shadow-sm ${ids.includes(myUserId) ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950" : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800"}`}
            >
              {emoji} {ids.length}
            </button>
          ))}
        </div>
      )}

      {selected && (
        <div className="mt-1 flex flex-wrap items-center gap-0.5 rounded-full border border-slate-200 bg-white px-1.5 py-1 shadow-md dark:border-slate-700 dark:bg-slate-800" role="toolbar" aria-label="Message actions">
          {REACTIONS.map((emoji) => (
            <button key={emoji} type="button" onClick={() => onReact(myReaction === emoji ? null : emoji)} aria-label={`React ${emoji}`} className={`rounded-full px-1.5 py-0.5 text-lg hover:bg-slate-100 dark:hover:bg-slate-700 ${myReaction === emoji ? "bg-emerald-100 dark:bg-emerald-900" : ""}`}>{emoji}</button>
          ))}
          <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />
          <button type="button" onClick={onReply} className={actionButton}><ReplyIcon width={14} height={14} />Reply</button>
          {mine && <button type="button" onClick={onEdit} className={actionButton}><EditIcon width={14} height={14} />Edit</button>}
          {canDelete && <button type="button" onClick={onDelete} className={`${actionButton} !text-red-600 dark:!text-red-400`}><TrashIcon width={14} height={14} />Delete</button>}
        </div>
      )}
    </div>
  );
};
