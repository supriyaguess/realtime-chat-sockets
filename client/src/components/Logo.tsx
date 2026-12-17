import { Link } from "react-router-dom";

export const Logo = ({ compact = false }: { compact?: boolean }) => (
  <Link to="/" className="inline-flex items-center gap-2 font-semibold tracking-tight">
    <span className="grid size-8 place-items-center rounded-lg bg-amber-500 text-white shadow-sm" aria-hidden>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M13 2 4 14h6l-1 8 9-12h-6z" /></svg>
    </span>
    {!compact && <span className="text-lg">FlashHuddle</span>}
  </Link>
);
