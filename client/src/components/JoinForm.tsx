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
    <form onSubmit={submit} className="mx-auto w-full max-w-md space-y-6 rounded-[28px] border-[1.5px] border-edge bg-surface p-7 sm:p-8">
      <div>
        <p className="text-sm font-semibold text-accent">You're invited to</p>
        <h1 className="mt-1 break-words font-display text-3xl font-extrabold tracking-tight">{room.name}</h1>
        <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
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
            <LockIcon className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" width={18} height={18} />
          </div>
        </Field>
      )}

      {room.locked && <ErrorText>The host has locked this room, so new people can't join.</ErrorText>}
      <ErrorText>{error}</ErrorText>
      <Button type="submit" loading={loading} className="w-full py-3.5 text-lg" disabled={room.locked}>Join the chat</Button>
      <p className="flex items-center justify-center gap-1.5 text-center text-[13px] text-muted"><LockIcon width={13} height={13} />Messages disappear when the room closes.</p>
    </form>
  );
};
