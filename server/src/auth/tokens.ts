import jwt from "jsonwebtoken";

export type Role = "creator" | "member";

export interface Session {
  userId: string;
  name: string;
  roomId: string;
  role: Role;
}

// A session token lasts until the given time. Rooms can be extended, so the
// caller passes the longest a room can live; the real expiry is checked on connect.
export const signSession = (secret: string, session: Session, expiresAtMs: number): string =>
  jwt.sign(session, secret, { expiresIn: Math.max(1, Math.floor((expiresAtMs - Date.now()) / 1000)) });

export const verifySession = (secret: string, token: string): Session | null => {
  try {
    const payload = jwt.verify(token, secret) as Partial<Session>;
    if (!payload.userId || !payload.name || !payload.roomId || !payload.role) return null;
    return { userId: payload.userId, name: payload.name, roomId: payload.roomId, role: payload.role };
  } catch {
    return null;
  }
};
