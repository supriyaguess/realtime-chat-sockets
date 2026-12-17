import { Link } from "react-router-dom";
import { ClockIcon } from "./Icons";
import { Logo } from "./Logo";

export const ClosedScreen = ({ title, text }: { title: string; text: string }) => (
  <div className="grid h-dvh place-items-center p-6">
    <div className="max-w-sm text-center">
      <div className="mb-8 flex justify-center"><Logo /></div>
      <div className="mx-auto mb-5 grid size-16 place-items-center rounded-full border-[1.5px] border-edge bg-sun text-ink"><ClockIcon width={28} height={28} /></div>
      <h1 className="font-display text-3xl font-extrabold tracking-tight">{title}</h1>
      <p className="mt-2 text-muted">{text}</p>
      <Link to="/" className="mt-7 inline-block rounded-full border-[1.5px] border-edge bg-accent px-6 py-3 font-semibold text-accent-ink hover:brightness-105">Start a new room</Link>
    </div>
  </div>
);
