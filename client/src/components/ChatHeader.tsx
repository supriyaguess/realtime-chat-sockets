import { Link } from "react-router-dom";
import { useCountdown } from "../hooks/useCountdown";
import type { ChatStatus } from "../hooks/useChat";
import { formatCountdown, urgencyOf } from "../lib/time";
import { BackIcon, ClockIcon, DownloadIcon, ShareIcon, UsersIcon } from "./Icons";
import { ThemeToggle } from "./ThemeToggle";
import { iconButton } from "./ui";

const URGENCY_STYLES = {
  calm: "border-edge/40 text-ink",
  soon: "border-edge bg-sun text-[#1c1a17]",
  now: "border-alarm bg-alarm text-white animate-pulse",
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
    <header className="z-10 flex items-center gap-1.5 border-b border-line bg-paper px-2 py-2 sm:px-4">
      <Link to="/" aria-label="Leave to the home page" className={iconButton}><BackIcon /></Link>

      <div className="min-w-0 flex-1 px-1">
        <h1 className="truncate font-display text-lg font-bold leading-tight tracking-tight">{name}</h1>
        <button type="button" onClick={onShowPeople} className="flex items-center gap-1.5 text-[13px] text-muted hover:text-ink" aria-label="Show people in this room">
          <UsersIcon width={13} height={13} />{memberCount} / {maxMembers}
          <span className="font-semibold text-[#1f8f57] dark:text-[#4cc98a]">· {onlineCount} online</span>
          {status !== "connected" && <span className="text-accent">· {status === "connecting" ? "connecting…" : "reconnecting…"}</span>}
        </button>
      </div>

      <div
        className={`inline-flex items-center gap-1.5 rounded-full border-[1.5px] px-3 py-1 font-display text-[15px] font-bold tabular-nums ${URGENCY_STYLES[urgencyOf(remaining)]}`}
        role="timer"
        aria-label={`Room closes in ${formatCountdown(remaining)}`}
      >
        <ClockIcon width={14} height={14} />{formatCountdown(remaining)}
      </div>

      {onExtend && (
        <button type="button" onClick={onExtend} aria-label="Add 15 minutes" title="Add 15 minutes" className="rounded-full border-[1.5px] border-edge/40 px-2.5 py-1 text-xs font-bold hover:border-edge hover:bg-paper-deep">+15m</button>
      )}
      <button type="button" onClick={onRecap} aria-label="Recap and export" title="Recap and export" className={iconButton}><DownloadIcon /></button>
      <button type="button" onClick={onShare} aria-label="Invite people" title="Invite people" className={iconButton}><ShareIcon /></button>
      <ThemeToggle />
    </header>
  );
};
