import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { hueFor, toRows, type Item } from "../lib/messages";
import { formatClock } from "../lib/time";
import { AlertIcon, ClockIcon } from "./Icons";

interface Props {
  items: Item[];
  myUserId: string;
  onRetry: (clientMsgId: string) => void;
}

const NEAR_BOTTOM_PX = 120;

export const MessageList = ({ items, myUserId, onRetry }: Props) => {
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const [unseen, setUnseen] = useState(0);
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
    const last = items[items.length - 1];
    const mine = last?.kind === "message" && last.message.userId === myUserId;
    if (stickToBottom.current || mine) scrollToBottom();
    else if (added > 0) setUnseen((n) => n + added);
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
              <Bubble key={item.key} item={item} mine={item.message.userId === myUserId} startsGroup={startsGroup} onRetry={onRetry} />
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

const Bubble = ({ item, mine, startsGroup, onRetry }: { item: Extract<Item, { kind: "message" }>; mine: boolean; startsGroup: boolean; onRetry: (id: string) => void }) => {
  const { message, status } = item;
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"} ${startsGroup ? "mt-2.5" : "mt-0.5"}`}>
      <div
        className={`max-w-[85%] rounded-2xl px-3 py-1.5 shadow-sm sm:max-w-[70%] ${
          mine ? "rounded-br-md bg-emerald-600 text-white dark:bg-emerald-700" : "rounded-bl-md bg-white text-slate-900 dark:bg-slate-800 dark:text-slate-100"
        } ${status === "sending" ? "opacity-70" : ""}`}
      >
        {!mine && startsGroup && <p className="sender-name text-[13px] font-semibold leading-tight" style={{ "--hue": hueFor(message.userId) } as CSSProperties}>{message.name}</p>}
        {/* text is rendered as a React text node, so any markup in it stays inert */}
        <p className="whitespace-pre-wrap break-words text-[15px] leading-snug">{message.text}</p>
        <p className={`mt-0.5 flex items-center justify-end gap-1 text-[11px] ${mine ? "text-emerald-100" : "text-slate-400"}`}>
          {status === "sending" && <ClockIcon width={11} height={11} aria-label="Sending" />}
          {status === "failed" ? (
            <button type="button" onClick={() => item.clientMsgId && onRetry(item.clientMsgId)} className="inline-flex items-center gap-1 font-medium text-red-100 underline">
              <AlertIcon width={11} height={11} /> Not sent. Retry
            </button>
          ) : (
            formatClock(message.ts)
          )}
        </p>
      </div>
    </div>
  );
};
