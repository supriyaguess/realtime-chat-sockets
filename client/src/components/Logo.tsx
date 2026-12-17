import { Link } from "react-router-dom";

// A timer ring with a gap, drawn in the brand colours.
export const LogoMark = ({ size = 30 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
    <rect width="32" height="32" rx="9" className="fill-ink" />
    <path d="M16 6.5a9.5 9.5 0 1 0 9.5 9.5" fill="none" stroke="var(--accent)" strokeWidth="3.4" strokeLinecap="round" />
    <circle cx="23.6" cy="8.4" r="2.2" fill="var(--sun)" />
  </svg>
);

export const Logo = () => (
  <Link to="/" className="inline-flex items-center gap-2.5">
    <LogoMark />
    <span className="font-display text-[22px] font-extrabold tracking-tight">FlashHuddle</span>
  </Link>
);
