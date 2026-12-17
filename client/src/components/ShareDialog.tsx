import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState } from "react";
import { roomUrl } from "../lib/session";
import { CheckIcon, CloseIcon, CopyIcon, ShareIcon } from "./Icons";
import { dialogClass, GhostButton, iconButton } from "./ui";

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
      className={dialogClass}
    >
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-extrabold tracking-tight">Invite people</h2>
            <p className="mt-1 text-sm text-muted">Anyone with this link can join until the room closes.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className={iconButton}><CloseIcon width={18} height={18} /></button>
        </div>

        <div className="mt-4 flex gap-2">
          <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Room link" className="min-w-0 flex-1 rounded-full border-[1.5px] border-edge/40 bg-paper px-4 py-2 text-sm" />
          <button type="button" onClick={copy} className="inline-flex items-center gap-1.5 rounded-full border-[1.5px] border-edge bg-accent px-4 py-2 text-sm font-semibold text-accent-ink hover:brightness-105">
            {copied ? <CheckIcon width={16} height={16} /> : <CopyIcon width={16} height={16} />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>

        <div className="mt-5 grid place-items-center rounded-3xl border-[1.5px] border-edge bg-white p-4">
          <QRCodeSVG value={url} size={168} marginSize={0} />
        </div>
        <p className="mt-2 text-center text-[13px] text-muted">Scan to join from a phone</p>

        {typeof navigator !== "undefined" && "share" in navigator && (
          <GhostButton type="button" onClick={nativeShare} className="mt-4 w-full"><ShareIcon width={16} height={16} /> Share…</GhostButton>
        )}
      </div>
    </dialog>
  );
};
