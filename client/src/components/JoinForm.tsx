import { useState, type FormEvent } from "react";
import { ApiError, joinRoom, type RoomInfo } from "../lib/api";
import { loadCreatorToken, saveSession, type StoredSession } from "../lib/session";
import { formatDuration } from "../lib/time";
import { LockIcon, UsersIcon } from "./Icons";
import { Button, ErrorText, Field, TextInput } from "./ui";

export const JoinForm = ({ room, onJoined }: { room: RoomInfo; onJoined: (session: StoredSession) => void }) => {
  const [name, setName] = useState(() => localStorage.getItem("fh:name") ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const minutesLeft = Math.max(1, Math.round((room.expiresAt - Date.now()) / 60_000));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const session = await joinRoom(room.id, { name: name.trim(), password: password || undefined, creatorToken: loadCreatorToken(room.id) });
      saveSession(room.id, session);
      localStorage.setItem("fh:name", session.name);
      onJoined(session);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong");
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="mx-auto w-full max-w-sm space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div>
        <p className="text-sm text-slate-500 dark:text-slate-400">You're invited to</p>
        <h1 className="mt-0.5 break-words text-2xl font-semibold tracking-tight">{room.name}</h1>
        <p className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5"><UsersIcon width={15} height={15} />{room.memberCount} / {room.maxMembers} joined</span>
          <span>Closes in about {formatDuration(minutesLeft)}</span>
        </p>
      </div>

      <Field label="Your name">
        <TextInput value={name} onChange={(e) => setName(e.target.value)} placeholder="What should we call you?" required minLength={2} maxLength={24} autoFocus autoComplete="nickname" />
      </Field>

      {room.hasPassword && (
        <Field label="Room password">
          <div className="relative">
            <TextInput type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="off" className="pl-10" />
            <LockIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" width={18} height={18} />
          </div>
        </Field>
      )}

      {room.locked && <ErrorText>The host has locked this room, so new people can't join.</ErrorText>}
      <ErrorText>{error}</ErrorText>
      <Button type="submit" loading={loading} className="w-full" disabled={room.locked}>Join the chat</Button>
      <p className="text-center text-xs text-slate-500 dark:text-slate-400">Messages disappear when the room closes.</p>
    </form>
  );
};
