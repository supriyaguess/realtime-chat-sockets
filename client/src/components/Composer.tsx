import { useRef, useState, type KeyboardEvent } from "react";
import { SendIcon } from "./Icons";

const MAX_LENGTH = 2000;

export const Composer = ({ onSend, disabled }: { onSend: (text: string) => void; disabled?: boolean }) => {
  const [text, setText] = useState("");
  const ref = useRef<HTMLTextAreaElement>(null);

  const resize = () => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  };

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
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="flex items-end gap-2 border-t border-slate-200 bg-white px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] dark:border-slate-800 dark:bg-slate-900">
      <textarea
        ref={ref}
        value={text}
        onChange={(e) => { setText(e.target.value); resize(); }}
        onKeyDown={onKeyDown}
        rows={1}
        maxLength={MAX_LENGTH}
        placeholder={disabled ? "This room has closed" : "Type a message"}
        disabled={disabled}
        aria-label="Message"
        className="max-h-32 min-h-11 flex-1 resize-none rounded-2xl border border-slate-300 bg-white px-4 py-2.5 text-base leading-snug outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/15 disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-950 dark:disabled:bg-slate-900"
      />
      <button type="submit" disabled={disabled || !text.trim()} aria-label="Send message" className="grid size-11 shrink-0 place-items-center rounded-full bg-emerald-600 text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">
        <SendIcon />
      </button>
    </form>
  );
};
