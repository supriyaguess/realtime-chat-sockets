import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

export const inputClass =
  "w-full rounded-2xl border-[1.5px] border-edge/40 bg-surface px-4 py-3 text-base text-ink outline-none transition placeholder:text-muted/70 focus:border-edge focus:ring-4 focus:ring-accent/25";

export const Field = ({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) => (
  <label className="block">
    <span className="mb-1.5 block text-sm font-semibold">{label}</span>
    {children}
    {hint && <span className="mt-1.5 block text-[13px] text-muted">{hint}</span>}
  </label>
);

export const TextInput = (props: InputHTMLAttributes<HTMLInputElement>) => <input {...props} className={`${inputClass} ${props.className ?? ""}`} />;

export const Button = ({ loading, children, className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { loading?: boolean }) => (
  <button
    {...rest}
    disabled={rest.disabled || loading}
    className={`inline-flex items-center justify-center gap-2 rounded-full border-[1.5px] border-edge bg-accent px-6 py-3 font-semibold text-accent-ink transition hover:brightness-105 active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
  >
    {loading && <span className="size-4 animate-spin rounded-full border-2 border-accent-ink/30 border-t-accent-ink" aria-hidden />}
    {children}
  </button>
);

export const GhostButton = ({ className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button
    {...rest}
    className={`inline-flex items-center justify-center gap-2 rounded-full border-[1.5px] border-edge/50 px-5 py-2.5 text-sm font-semibold transition hover:border-edge hover:bg-paper-deep ${className}`}
  />
);

export const ErrorText = ({ children }: { children: ReactNode }) =>
  children ? <p role="alert" className="rounded-2xl border-[1.5px] border-alarm/40 bg-alarm/10 px-4 py-2.5 text-sm text-alarm">{children}</p> : null;

export const Spinner = ({ label }: { label?: string }) => (
  <div className="grid h-full place-items-center p-8" role="status">
    <div className="flex flex-col items-center gap-3 text-muted">
      <span className="size-8 animate-spin rounded-full border-[3px] border-line border-t-accent" />
      {label && <span className="text-sm">{label}</span>}
    </div>
  </div>
);

// Round, outlined icon button used in headers and dialogs.
export const iconButton = "grid size-10 place-items-center rounded-full text-ink transition hover:bg-paper-deep";

export const dialogClass =
  "m-auto w-[min(92vw,24rem)] rounded-[28px] border-[1.5px] border-edge bg-surface p-0 text-ink backdrop:bg-ink/50";
