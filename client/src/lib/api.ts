// An empty VITE_API_URL means "same origin", which is how the nginx stack serves the app.
const configured = import.meta.env.VITE_API_URL as string | undefined;
export const API_URL = configured === undefined ? "http://localhost:4000" : configured.replace(/\/+$/, "");

export interface RoomInfo {
  id: string;
  name: string;
  expiresAt: number;
  maxMembers: number;
  hasPassword: boolean;
  locked: boolean;
  memberCount: number;
  // true when the server has the AI summary worker running
  summaryEnabled?: boolean;
}

export interface JoinResponse {
  token: string;
  userId: string;
  name: string;
  role: "creator" | "member";
  expiresAt: number;
}

export interface CreateRoomInput {
  name: string;
  ttlMinutes: number;
  maxMembers: number;
  password?: string;
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

const request = async <T>(path: string, init?: { body?: unknown; token?: string }): Promise<T> => {
  let res: Response;
  try {
    res = await fetch(API_URL + path, {
      method: init?.body ? "POST" : "GET",
      headers: { "content-type": "application/json", ...(init?.token && { authorization: `Bearer ${init.token}` }) },
      body: init?.body ? JSON.stringify(init.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Can't reach the server. If it was idle it may take up to a minute to wake up, please try again.", "NETWORK");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.message || "Something went wrong", data.code);
  return data as T;
};

export const createRoom = (input: CreateRoomInput) =>
  request<{ roomId: string; creatorToken: string; expiresAt: number }>("/rooms", { body: input });

export const getRoom = (id: string) => request<RoomInfo>(`/rooms/${encodeURIComponent(id)}`);

export const joinRoom = (id: string, body: { name: string; password?: string; creatorToken?: string }, previousToken?: string) =>
  request<JoinResponse>(`/rooms/${encodeURIComponent(id)}/join`, { body, token: previousToken });

export const extendRoom = (id: string, minutes: number, token: string) =>
  request<{ expiresAt: number }>(`/rooms/${encodeURIComponent(id)}/extend`, { body: { minutes }, token });

export interface Summary {
  text: string;
  messageCount: number;
  createdAt: number;
}

export const requestSummary = (id: string, token: string) =>
  request<{ requestId: string }>(`/rooms/${encodeURIComponent(id)}/summary`, { body: {}, token });

export const getSummary = (id: string, token: string) => request<Summary>(`/rooms/${encodeURIComponent(id)}/summary`, { token });

// Downloads the transcript. A plain link can't send the auth header, so it is fetched and saved from memory.
export const downloadTranscript = async (id: string, token: string): Promise<void> => {
  const res = await fetch(`${API_URL}/rooms/${encodeURIComponent(id)}/export`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) throw new ApiError(res.status, "Couldn't export the chat");
  const url = URL.createObjectURL(await res.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = /filename="?([^";]+)"?/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "chat.txt";
  link.click();
  URL.revokeObjectURL(url);
};
