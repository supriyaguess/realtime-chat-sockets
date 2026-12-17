import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { ChatView } from "../components/ChatView";
import { ClosedScreen } from "../components/ClosedScreen";
import { JoinForm } from "../components/JoinForm";
import { Logo } from "../components/Logo";
import { ThemeToggle } from "../components/ThemeToggle";
import { Button, Spinner } from "../components/ui";
import { ApiError, getRoom, type RoomInfo } from "../lib/api";
import { loadSession, type StoredSession } from "../lib/session";

type State =
  | { kind: "loading" }
  | { kind: "gone" }
  | { kind: "error"; message: string }
  | { kind: "ready"; room: RoomInfo };

export const RoomPage = () => {
  const { roomId = "" } = useParams();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [session, setSession] = useState<StoredSession | null>(() => loadSession(roomId));

  const load = useCallback(() => {
    setState({ kind: "loading" });
    getRoom(roomId)
      .then((room) => setState({ kind: "ready", room }))
      .catch((err) => setState(err instanceof ApiError && err.status === 404 ? { kind: "gone" } : { kind: "error", message: err.message }));
  }, [roomId]);

  useEffect(() => {
    setSession(loadSession(roomId));
    load();
  }, [roomId, load]);

  const onLostAccess = useCallback(() => setSession(null), []);

  if (state.kind === "loading") return <div className="h-dvh"><Spinner label="Opening room…" /></div>;
  if (state.kind === "gone") return <ClosedScreen title="This room isn't available" text="The link may be wrong, or the room has already ended." />;

  if (state.kind === "error") {
    return (
      <div className="grid h-dvh place-items-center p-6 text-center">
        <div className="max-w-sm space-y-4">
          <p className="text-slate-600 dark:text-slate-300">{state.message}</p>
          <Button onClick={load}>Try again</Button>
        </div>
      </div>
    );
  }

  if (session) return <ChatView roomInfo={state.room} session={session} onLostAccess={onLostAccess} />;

  return (
    <div className="flex min-h-dvh flex-col px-4">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between py-4"><Logo /><ThemeToggle /></header>
      <main className="grid flex-1 place-items-center pb-16"><JoinForm room={state.room} onJoined={setSession} /></main>
    </div>
  );
};
