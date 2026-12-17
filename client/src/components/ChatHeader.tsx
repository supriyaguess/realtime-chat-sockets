import { Link } from "react-router-dom";
import { useCountdown } from "../hooks/useCountdown";
import type { ChatStatus } from "../hooks/useChat";
import { formatCountdown, urgencyOf } from "../lib/time";
import { BackIcon, ClockIcon, DownloadIcon, ShareIcon, UsersIcon } from "./Icons";
import { ThemeToggle } from "./ThemeToggle";

const URGENCY_STYLES = {
  calm: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200",
  soon: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  now: "bg-red-100 text-red-700 animate-pulse dark:bg-red-950 dark:text-red-300",
} as const;

interface Props {
  name: string;
  expiresAt: number;
  memberCount: number;
  onlineCount: number;
  maxMembers: number;
  status: ChatStatus;
  onShare: () => void;
  onShowPeople: () => void;
  onRecap: () => void;
  // only passed for the host
  onExtend?: () => void;
}

export const ChatHeader = ({ name, expiresAt, memberCount, onlineCount, maxMembers, status, onShare, onShowPeople, onRecap, onExtend }: Props) => {
  const remaining = useCountdown(expiresAt);

  return (
    <header className="z-10 flex items-center gap-2 border-b border-slate-200 bg-white/95 px-2 py-2 backdrop-blur sm:px-4 dark:border-slate-800 dark:bg-slate-900/95">
      <Link to="/" aria-label="Leave to the home page" className="grid size-9 place-items-center rounded-full text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><BackIcon /></Link>

      <div className="min-w-0 flex-1">
        <h1 className="truncate text-base font-semibold leading-tight">{name}</h1>
        <button type="button" onClick={onShowPeople} className="flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200" aria-label="Show people in this room">
          <UsersIcon width={13} height={13} />{memberCount} / {maxMembers}
          <span className="text-emerald-600 dark:text-emerald-400">· {onlineCount} online</span>
          {status !== "connected" && <span className="text-amber-600 dark:text-amber-400">· {status === "connecting" ? "connecting…" : "reconnecting…"}</span>}
        </button>
      </div>

      <div
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm font-medium tabular-nums ${URGENCY_STYLES[urgencyOf(remaining)]}`}
        role="timer"
        aria-label={`Room closes in ${formatCountdown(remaining)}`}
      >
        <ClockIcon width={14} height={14} />{formatCountdown(remaining)}
      </div>

      {onExtend && (
        <button type="button" onClick={onExtend} aria-label="Add 15 minutes" title="Add 15 minutes" className="rounded-full border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800">+15m</button>
      )}
      <button type="button" onClick={onRecap} aria-label="Recap and export" title="Recap and export" className="grid size-9 place-items-center rounded-full text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><DownloadIcon /></button>
      <button type="button" onClick={onShare} aria-label="Invite people" className="grid size-9 place-items-center rounded-full text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><ShareIcon /></button>
      <ThemeToggle />
    </header>
  );
};
