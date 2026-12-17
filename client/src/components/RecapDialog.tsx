import { useEffect, useRef, useState } from "react";
import { downloadTranscript, type Summary } from "../lib/api";
import { CloseIcon, DownloadIcon, SparkleIcon } from "./Icons";
import { Button, ErrorText } from "./ui";

interface Props {
  open: boolean;
  onClose: () => void;
  roomId: string;
  token: string;
  summaryEnabled: boolean;
  summary: Summary | null;
  state: "idle" | "working" | "failed";
  error: string | null;
  onSummarize: () => void;
  onOpen: () => void;
}

export const RecapDialog = ({ open, onClose, roomId, token, summaryEnabled, summary, state, error, onSummarize, onOpen }: Props) => {
  const ref = useRef<HTMLDialogElement>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      onOpen();
    }
    if (!open && dialog.open) dialog.close();
    // onOpen only loads the saved summary when the dialog opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const exportChat = async () => {
    setExporting(true);
    setExportError(null);
    try {
      await downloadTranscript(roomId, token);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : "Couldn't export the chat");
    } finally {
      setExporting(false);
    }
  };

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      className="m-auto w-[min(92vw,26rem)] rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-xl backdrop:bg-slate-950/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    >
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Recap</h2>
            <p className="text-sm text-slate-500 dark:text-slate-400">Keep a copy before the room disappears.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><CloseIcon width={18} height={18} /></button>
        </div>

        <Button type="button" onClick={exportChat} loading={exporting} className="mt-4 w-full">
          <span className="inline-flex items-center gap-2"><DownloadIcon width={16} height={16} />Download chat (.txt)</span>
        </Button>
        {exportError && <div className="mt-2"><ErrorText>{exportError}</ErrorText></div>}

        {summaryEnabled && (
          <section className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-800" aria-label="AI summary">
            <h3 className="flex items-center gap-2 font-semibold"><SparkleIcon width={16} height={16} className="text-violet-500" />AI summary</h3>
            {summary && (
              <div className="mt-3 whitespace-pre-wrap rounded-xl bg-violet-50 p-3 text-sm leading-relaxed dark:bg-violet-950/40">
                {summary.text}
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Based on {summary.messageCount} messages</p>
              </div>
            )}
            {state === "failed" && error && <div className="mt-3"><ErrorText>{error}</ErrorText></div>}
            <Button type="button" onClick={onSummarize} loading={state === "working"} className="mt-3 w-full !bg-violet-600 hover:!bg-violet-700">
              {summary ? "Summarise again" : "Summarise this chat"}
            </Button>
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              The messages are sent to Google Gemini to write the summary. Names are replaced by labels first. On the free plan Google may use the text to improve its products, so don't use this for private chats.
            </p>
          </section>
        )}
      </div>
    </dialog>
  );
};
