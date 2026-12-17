import { useEffect, useRef } from "react";
import { hueFor, type Member } from "../lib/messages";
import { CloseIcon } from "./Icons";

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
      className="m-auto w-[min(92vw,22rem)] rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    >
      <div className="p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">People ({members.length})</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><CloseIcon width={18} height={18} /></button>
        </div>
        <ul className="mt-3 max-h-80 space-y-1 overflow-y-auto">
          {sorted.map((m) => (
            <li key={m.userId} className="flex items-center gap-3 rounded-lg px-2 py-1.5">
              <span className="sender-name grid size-8 place-items-center rounded-full bg-slate-100 text-sm font-semibold dark:bg-slate-800" style={{ "--hue": hueFor(m.userId) } as React.CSSProperties}>{m.name.slice(0, 1).toUpperCase()}</span>
              <span className="flex-1 truncate">{m.name}{m.userId === myUserId && " (you)"}</span>
              {m.role === "creator" && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">Host</span>}
              {host && m.role !== "creator" && (
                <button type="button" onClick={() => { if (window.confirm(`Remove ${m.name} from this room?`)) host.onKick(m.userId); }} className="rounded-full px-2 py-0.5 text-xs font-medium text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950">Remove</button>
              )}
              <span className={`size-2.5 rounded-full ${online.includes(m.userId) ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600"}`} role="img" aria-label={online.includes(m.userId) ? "Online" : "Offline"} />
            </li>
          ))}
        </ul>
        {host && (
          <label className="mt-4 flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2.5 text-sm dark:border-slate-700">
            <span><span className="block font-medium">Lock room</span><span className="text-xs text-slate-500 dark:text-slate-400">Nobody new can join while locked</span></span>
            <input type="checkbox" checked={host.locked} onChange={host.onToggleLock} className="size-5 accent-emerald-600" />
          </label>
        )}
      </div>
    </dialog>
  );
};
