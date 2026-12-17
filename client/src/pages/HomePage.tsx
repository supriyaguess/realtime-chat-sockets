import { CreateRoomForm } from "../components/CreateRoomForm";
import { Logo } from "../components/Logo";
import { ThemeToggle } from "../components/ThemeToggle";

const STEPS = [
  ["Create", "Pick a name and how long it should live."],
  ["Share", "Send the link or show the QR code."],
  ["Chat", "People join with just a name. No signup."],
  ["Gone", "When time is up the room and its messages are deleted."],
];

export const HomePage = () => (
  <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-4 sm:px-6">
    <header className="flex items-center justify-between py-4"><Logo /><ThemeToggle /></header>

    <main className="grid flex-1 items-center gap-10 py-6 lg:grid-cols-2 lg:gap-16">
      <section>
        <p className="mb-3 inline-flex rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">Group chat that cleans up after itself</p>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">A chat room that <span className="text-emerald-600 dark:text-emerald-400">disappears</span> when the time is up.</h1>
        <p className="mt-4 max-w-lg text-lg text-slate-600 dark:text-slate-300">Spin up a room in seconds, share one link, and talk. Nothing is kept afterwards, so it's perfect for meetings, events and quick groups.</p>

        <ol className="mt-8 grid gap-3 sm:grid-cols-2">
          {STEPS.map(([title, text], i) => (
            <li key={title} className="flex gap-3">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-slate-200 text-sm font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{i + 1}</span>
              <span><span className="block font-medium">{title}</span><span className="text-sm text-slate-500 dark:text-slate-400">{text}</span></span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-label="Create a room"><CreateRoomForm /></section>
    </main>

    <footer className="py-5 text-center text-xs text-slate-500 dark:text-slate-400">Rooms are temporary. Don't share anything you need to keep.</footer>
  </div>
);
