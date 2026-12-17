import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { ChatMessage } from "../lib/messages";
import { CloseIcon, EditIcon, ReplyIcon, SendIcon } from "./Icons";

const MAX_LENGTH = 2000;

interface Props {
  onSend: (text: string) => void;
  onTyping: () => void;
  disabled?: boolean;
  replyTo: ChatMessage | null;
  editing: ChatMessage | null;
  onCancel: () => void;
  // names of people typing right now
  typingNames: string[];
}

const typingText = (names: string[]) =>
  names.length === 1 ? `${names[0]} is typing…` : names.length === 2 ? `${names[0]} and ${names[1]} are typing…` : "Several people are typing…";

export const Composer = ({ onSend, onTyping, disabled, replyTo, editing, onCancel, typingNames }: Props) => {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  const resize = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  };

  // start editing: load the message text; stop editing: clear the box
  useEffect(() => {
    setText(editing?.text ?? "");
    requestAnimationFrame(() => {
      resize();
      if (editing || replyTo) ref.current?.focus();
    });
  }, [editing, replyTo]);

  const submit = () => {
    if (!text.trim() || disabled) return;
    onSend(text);
    setText("");
    requestAnimationFrame(resize);
    ref.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends, Shift+Enter adds a new line. Don't send while an IME is composing.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
    if (e.key === "Escape" && (editing || replyTo)) onCancel();
  };

  const banner = editing ? { icon: <EditIcon width={14} height={14} />, title: "Editing message", body: editing.text } : replyTo ? { icon: <ReplyIcon width={14} height={14} />, title: `Replying to ${replyTo.name}`, body: replyTo.text } : null;

  return (
    <div className="border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <p className="h-5 px-4 pt-1 text-xs italic text-slate-500 dark:text-slate-400" aria-live="polite">{typingNames.length > 0 && typingText(typingNames)}</p>

      {banner && (
        <div className="mx-3 mb-1 flex items-center gap-2 rounded-lg border-l-4 border-emerald-500 bg-slate-100 px-3 py-1.5 text-xs dark:bg-slate-800">
          {banner.icon}
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{banner.title}</p>
            <p className="truncate opacity-80">{banner.body}</p>
          </div>
          <button type="button" onClick={onCancel} aria-label="Cancel" className="rounded-full p-1 hover:bg-slate-200 dark:hover:bg-slate-700"><CloseIcon width={14} height={14} /></button>
        </div>
      )}

      <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="flex items-end gap-2 px-3 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-1">
        <textarea
          ref={ref}
          value={text}
          onChange={(e) => { setText(e.target.value); resize(); if (!editing) onTyping(); }}
          onKeyDown={onKeyDown}
          rows={1}
          maxLength={MAX_LENGTH}
          placeholder={disabled ? "This room has closed" : "Type a message"}
          disabled={disabled}
          aria-label="Message"
          className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-slate-300 bg-white px-4 py-2.5 text-base leading-snug outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:disabled:bg-slate-900"
        />
        <button type="submit" disabled={disabled || !text.trim()} aria-label={editing ? "Save edit" : "Send message"} className="grid size-11 shrink-0 place-items-center rounded-full bg-emerald-600 text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">
          <SendIcon />
        </button>
      </form>
    </div>
  );
};
