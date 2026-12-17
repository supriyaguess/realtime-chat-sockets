// What the browser remembers about a room: the session token (so a refresh
// doesn't kick you out) and, for the host, the secret that proves they own it.
export interface StoredSession {
  token: string;
  userId: string;
  name: string;
  role: "creator" | "member";
  expiresAt: number;
}

const sessionKey = (roomId: string) => `fh:session:${roomId}`;
const creatorKey = (roomId: string) => `fh:creator:${roomId}`;

export const loadSession = (roomId: string): StoredSession | null => {
  try {
    const raw = localStorage.getItem(sessionKey(roomId));
    if (!raw) return null;
    const session = JSON.parse(raw) as StoredSession;
    if (session.expiresAt <= Date.now()) {
      clearSession(roomId);
      return null;
    }
    return session;
  } catch {
    return null;
  }
};

export const saveSession = (roomId: string, session: StoredSession) =>
  localStorage.setItem(sessionKey(roomId), JSON.stringify(session));

export const clearSession = (roomId: string) => localStorage.removeItem(sessionKey(roomId));

export const saveCreatorToken = (roomId: string, token: string) => localStorage.setItem(creatorKey(roomId), token);
export const loadCreatorToken = (roomId: string) => localStorage.getItem(creatorKey(roomId)) ?? undefined;

export const roomUrl = (roomId: string) => `${window.location.origin}/r/${roomId}`;
