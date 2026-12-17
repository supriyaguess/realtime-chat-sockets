import { useEffect, useRef } from "react";
import { hueFor, type Member } from "../lib/messages";
import { CloseIcon } from "./Icons";
import { dialogClass, iconButton } from "./ui";

interface Props {
  open: boolean;
  onClose: () => void;
  members: Member[];
  online: string[];
  myUserId: string;
  // host controls, only passed for the host
  host?: { locked: boolean; onKick: (userId: string) => void; onToggleLock: () => void };
}

export const MembersDialog = ({ open, onClose, members, online, myUserId, host }: Props) => {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // online people first, then by name
  const sorted = [...members].sort((a, b) => Number(online.includes(b.userId)) - Number(online.includes(a.userId)) || a.name.localeCompare(b.name));

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className={dialogClass}
    >
      <div className="p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-2xl font-extrabold tracking-tight">People ({members.length})</h2>
          <button type="button" onClick={onClose} aria-label="Close" className={iconButton}><CloseIcon width={18} height={18} /></button>
        </div>
        <ul className="mt-3 max-h-80 space-y-1 overflow-y-auto">
          {sorted.map((m) => (
            <li key={m.userId} className="flex items-center gap-3 rounded-lg px-2 py-1.5">
              <span className="sender-name grid size-8 place-items-center rounded-full border-[1.5px] border-edge/40 bg-paper text-sm font-bold" style={{ "--hue": hueFor(m.userId) } as React.CSSProperties}>{m.name.slice(0, 1).toUpperCase()}</span>
              <span className="flex-1 truncate">{m.name}{m.userId === myUserId && " (you)"}</span>
              {m.role === "creator" && <span className="rounded-full bg-sun px-2.5 py-0.5 text-xs font-bold text-ink">Host</span>}
              {host && m.role !== "creator" && (
                <button type="button" onClick={() => { if (window.confirm(`Remove ${m.name} from this room?`)) host.onKick(m.userId); }} className="rounded-full px-2 py-0.5 text-xs font-medium text-alarm hover:bg-alarm/10">Remove</button>
              )}
              <span className={`size-2.5 rounded-full ${online.includes(m.userId) ? "bg-[#2fb36d]" : "bg-line"}`} role="img" aria-label={online.includes(m.userId) ? "Online" : "Offline"} />
            </li>
          ))}
        </ul>
        {host && (
          <label className="mt-4 flex cursor-pointer items-center justify-between gap-3 rounded-2xl border-[1.5px] border-edge/40 px-4 py-3 text-sm">
            <span><span className="block font-medium">Lock room</span><span className="text-[13px] text-muted">Nobody new can join while locked</span></span>
            <input type="checkbox" checked={host.locked} onChange={host.onToggleLock} className="size-5 accent-[var(--accent)]" />
          </label>
        )}
      </div>
    </dialog>
  );
};
