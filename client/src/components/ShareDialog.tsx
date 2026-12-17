import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";
import { roomUrl } from "../lib/session";
import { CheckIcon, CloseIcon, CopyIcon, ShareIcon } from "./Icons";

interface Props {
  roomId: string;
  roomName: string;
  open: boolean;
  onClose: () => void;
}

export const ShareDialog = ({ roomId, roomName, open, onClose }: Props) => {
  const ref = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);
  const url = roomUrl(roomId);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard can be blocked; the link stays selectable in the field
    }
  };

  const nativeShare = () => navigator.share?.({ title: `Join "${roomName}" on FlashHuddle`, url }).catch(() => {});

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(92vw,22rem)] rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    >
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Invite people</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">Anyone with this link can join until the room closes.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><CloseIcon width={18} height={18} /></button>
        </div>

        <div className="mt-4 flex gap-2">
          <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Room link" className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950" />
          <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-700">
            {copied ? <CheckIcon width={16} height={16} /> : <CopyIcon width={16} height={16} />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>

        <div className="mt-5 grid place-items-center rounded-xl bg-white p-4">
          <QRCodeSVG value={url} size={168} marginSize={0} />
        </div>
        <p className="mt-2 text-center text-xs text-slate-500 dark:text-slate-400">Scan to join from a phone</p>

        {typeof navigator !== "undefined" && "share" in navigator && (
          <button type="button" onClick={nativeShare} className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 py-2.5 text-sm font-medium hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800">
            <ShareIcon width={16} height={16} /> Share…
          </button>
        )}
      </div>
    </dialog>
  );
};
