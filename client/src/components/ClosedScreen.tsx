import { Link } from "react-router-dom";
import { ClockIcon } from "./Icons";
import { Logo } from "./Logo";

export const ClosedScreen = ({ title, text }: { title: string; text: string }) => (
  <div className="grid h-dvh place-items-center p-6">
    <div className="max-w-sm text-center">
      <div className="mb-8 flex justify-center"><Logo /></div>
      <div className="mx-auto mb-4 grid size-14 place-items-center rounded-full bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"><ClockIcon width={26} height={26} /></div>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-2 text-slate-500 dark:text-slate-400">{text}</p>
      <Link to="/" className="mt-6 inline-block rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700">Start a new room</Link>
    </div>
  </div>
);
