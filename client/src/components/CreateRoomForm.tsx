import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, createRoom, joinRoom } from "../lib/api";
import { saveCreatorToken, saveSession } from "../lib/session";
import { formatDuration } from "../lib/time";
import { LockIcon } from "./Icons";
import { Button, ErrorText, Field, TextInput } from "./ui";

const DURATIONS = [15, 60, 360, 1440];

export const CreateRoomForm = () => {
  const navigate = useNavigate();
  const [roomName, setRoomName] = useState("");
  const [yourName, setYourName] = useState(() => localStorage.getItem("fh:name") ?? "");
  const [ttl, setTtl] = useState(60);
  const [maxMembers, setMaxMembers] = useState(10);
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const room = await createRoom({ name: roomName.trim(), ttlMinutes: ttl, maxMembers, password: usePassword ? password : undefined });
      saveCreatorToken(room.roomId, room.creatorToken);
      // the host joins straight away, using the secret that proves they own the room
      const session = await joinRoom(room.roomId, { name: yourName.trim(), creatorToken: room.creatorToken });
      saveSession(room.roomId, session);
      localStorage.setItem("fh:name", yourName.trim());
      navigate(`/r/${room.roomId}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong");
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 dark:border-slate-800 dark:bg-slate-900">
      <Field label="Room name">
        <TextInput value={roomName} onChange={(e) => setRoomName(e.target.value)} placeholder="Friday standup, Study group…" required maxLength={60} />
      </Field>

      <Field label="Your name" hint="This is how others see you. No account needed.">
        <TextInput value={yourName} onChange={(e) => setYourName(e.target.value)} placeholder="Asha" required minLength={2} maxLength={24} autoComplete="nickname" />
      </Field>

      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-slate-700 dark:text-slate-300">Room lasts</legend>
        <div className="grid grid-cols-4 gap-2" role="radiogroup">
          {DURATIONS.map((minutes) => (
            <button
              key={minutes}
              type="button"
              role="radio"
              aria-checked={ttl === minutes}
              onClick={() => setTtl(minutes)}
              className={`rounded-xl border px-2 py-2.5 text-sm font-medium transition ${
                ttl === minutes
                  ? "border-emerald-600 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : "border-slate-300 text-slate-700 hover:border-slate-400 dark:border-slate-700 dark:text-slate-300 dark:hover:border-slate-600"
              }`}
            >
              {formatDuration(minutes)}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">After that the room closes and every message is deleted.</p>
      </fieldset>

      <Field label={`Max people: ${maxMembers}`}>
        <input type="range" min={2} max={50} value={maxMembers} onChange={(e) => setMaxMembers(Number(e.target.value))} className="w-full accent-emerald-600" />
      </Field>

      <div>
        <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700 dark:text-slate-300">
          <input type="checkbox" checked={usePassword} onChange={(e) => setUsePassword(e.target.checked)} className="size-4 accent-emerald-600" />
          <LockIcon width={16} height={16} /> Protect with a password
        </label>
        {usePassword && (
          <div className="mt-2">
            <TextInput type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 4 characters" required minLength={4} maxLength={64} autoComplete="new-password" aria-label="Room password" />
          </div>
        )}
      </div>

      <ErrorText>{error}</ErrorText>
      <Button type="submit" loading={loading} className="w-full">Create room</Button>
    </form>
  );
};
