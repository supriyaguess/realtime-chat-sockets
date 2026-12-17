// "1:05:09" for long rooms, "04:32" for the last hour.
export const formatCountdown = (ms: number): string => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
};

export type Urgency = "calm" | "soon" | "now";

export const urgencyOf = (ms: number): Urgency => (ms <= 60_000 ? "now" : ms <= 5 * 60_000 ? "soon" : "calm");

export const formatDuration = (minutes: number): string =>
  minutes < 60 ? `${minutes} min` : minutes % 60 === 0 ? `${minutes / 60} hr` : `${Math.floor(minutes / 60)} hr ${minutes % 60} min`;

export const formatClock = (ts: number): string =>
  new Date(ts).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
