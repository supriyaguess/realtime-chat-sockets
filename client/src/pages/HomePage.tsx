import { CreateRoomForm } from "../components/CreateRoomForm";
import { LockIcon } from "../components/Icons";
import { Logo } from "../components/Logo";
import { ThemeToggle } from "../components/ThemeToggle";

const STEPS = [
  "Pick a name and how long the room should live.",
  "Send the link, or show the QR code.",
  "People join with just a name. No signup.",
  "When the timer ends, the room and its messages are deleted.",
];

export const HomePage = () => (
  <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-5 sm:px-8">
    <header className="flex items-center justify-between py-5"><Logo /><ThemeToggle /></header>

    <main className="grid flex-1 items-center gap-12 pb-10 pt-4 lg:grid-cols-[1.1fr_1fr] lg:gap-20">
      <section>
        <h1 className="font-display text-[44px] font-extrabold leading-[1.02] tracking-tight sm:text-6xl">
          Chat now.<br />It's gone when the <span className="rounded-lg bg-sun px-2 text-ink">clock</span> runs out.
        </h1>
        <p className="mt-6 max-w-md text-lg leading-relaxed text-muted">
          Open a room, share one link and talk. Good for a meeting, an event or a quick group that doesn't need to last.
        </p>

        <ol className="mt-10 max-w-md">
          {STEPS.map((text, i) => (
            <li key={text} className="relative flex gap-4 pb-6 last:pb-0">
              {i < STEPS.length - 1 && <span className="absolute left-[15px] top-9 h-[calc(100%-2rem)] w-px bg-edge/30" aria-hidden />}
              <span className="grid size-8 shrink-0 place-items-center rounded-full border-[1.5px] border-edge text-sm font-semibold">{i + 1}</span>
              <span className="pt-1 text-[17px]">{text}</span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-label="Create a room"><CreateRoomForm /></section>
    </main>

    <footer className="flex items-center justify-center gap-2 py-6 text-sm text-muted">
      <LockIcon width={14} height={14} /> Rooms are temporary. Don't share anything you need to keep.
    </footer>
  </div>
);
