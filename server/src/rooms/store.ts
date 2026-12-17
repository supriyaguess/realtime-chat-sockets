import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { nanoid } from "nanoid";
import bcrypt from "bcryptjs";
import type { Redis } from "ioredis";
import type { Role } from "../auth/tokens.js";
import { MAX_ROOM_MINUTES, type CreateRoomInput } from "./schemas.js";

// Keys outlive the room by a little, so the last socket events still resolve.
const GRACE_MS = 60_000;
const STREAM_MAX_LEN = 200;
const DEDUPE_SECONDS = 300;

export interface RoomInfo {
  id: string;
  name: string;
  createdAt: number;
  expiresAt: number;
  maxMembers: number;
  hasPassword: boolean;
  locked: boolean;
  memberCount: number;
}

export interface ChatMessage {
  id: string;
  userId: string;
  name: string;
  text: string;
  ts: number;
}

export type JoinResult =
  | { ok: true; role: Role; userId: string; name: string; expiresAt: number }
  | { ok: false; reason: "not_found" | "locked" | "full" | "name_taken" | "bad_password" };

const keys = (id: string) => ({
  room: `room:${id}`,
  members: `room:${id}:members`,
  names: `room:${id}:names`,
  msgs: `room:${id}:msgs`,
});

// Adds a member in one atomic step: the capacity check, the name check and the
// insert can't be interleaved with another join. Returns a status code.
const JOIN_SCRIPT = `
if redis.call('EXISTS', KEYS[1]) == 0 then return -1 end
local existing = redis.call('HGET', KEYS[2], ARGV[1])
if existing then return 0 end
if redis.call('HGET', KEYS[1], 'locked') == '1' and ARGV[5] ~= '1' then return -2 end
local max = tonumber(redis.call('HGET', KEYS[1], 'maxMembers'))
if redis.call('HLEN', KEYS[2]) >= max then return -3 end
if redis.call('HEXISTS', KEYS[3], ARGV[2]) == 1 then return -4 end
redis.call('HSET', KEYS[2], ARGV[1], ARGV[3])
redis.call('HSET', KEYS[3], ARGV[2], ARGV[1])
redis.call('PEXPIREAT', KEYS[2], ARGV[4])
redis.call('PEXPIREAT', KEYS[3], ARGV[4])
return 1
`;

const hashSecret = (secret: string) => createHash("sha256").update(secret).digest("hex");

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

export class RoomStore {
  constructor(private readonly redis: Redis) {
    this.redis.defineCommand("joinRoom", { numberOfKeys: 3, lua: JOIN_SCRIPT });
  }

  async create(input: CreateRoomInput) {
    const id = nanoid(10);
    const creatorToken = randomBytes(24).toString("hex");
    const createdAt = Date.now();
    const expiresAt = createdAt + input.ttlMinutes * 60_000;
    const k = keys(id);

    const fields: Record<string, string> = {
      name: input.name,
      createdAt: String(createdAt),
      expiresAt: String(expiresAt),
      maxMembers: String(input.maxMembers),
      creatorHash: hashSecret(creatorToken),
      locked: "0",
    };
    if (input.password) fields.passwordHash = await bcrypt.hash(input.password, 10);

    await this.redis.multi().hset(k.room, fields).pexpireat(k.room, expiresAt + GRACE_MS).exec();
    return { id, creatorToken, expiresAt };
  }

  async get(id: string): Promise<RoomInfo | null> {
    const k = keys(id);
    const [data, memberCount] = await Promise.all([this.redis.hgetall(k.room), this.redis.hlen(k.members)]);
    if (!data.name) return null;

    const expiresAt = Number(data.expiresAt);
    // the grace period keeps keys around briefly, but the room is already closed
    if (expiresAt <= Date.now()) return null;

    return {
      id,
      name: data.name,
      createdAt: Number(data.createdAt),
      expiresAt,
      maxMembers: Number(data.maxMembers),
      hasPassword: Boolean(data.passwordHash),
      locked: data.locked === "1",
      memberCount,
    };
  }

  async join(id: string, args: { name: string; password?: string; creatorToken?: string; existingUserId?: string }): Promise<JoinResult> {
    const k = keys(id);
    const data = await this.redis.hgetall(k.room);
    if (!data.name || Number(data.expiresAt) <= Date.now()) return { ok: false, reason: "not_found" };

    const isCreator = Boolean(args.creatorToken && safeEqual(hashSecret(args.creatorToken), data.creatorHash ?? ""));
    // the creator doesn't need the password
    if (data.passwordHash && !isCreator) {
      const matches = args.password ? await bcrypt.compare(args.password, data.passwordHash) : false;
      if (!matches) return { ok: false, reason: "bad_password" };
    }

    const userId = args.existingUserId || nanoid(12);
    const role: Role = isCreator ? "creator" : "member";
    const expiresAt = Number(data.expiresAt);
    const record = JSON.stringify({ name: args.name, role, joinedAt: Date.now() });

    const code = (await (this.redis as unknown as JoinCommand).joinRoom(
      k.room, k.members, k.names, userId, args.name.toLowerCase(), record, expiresAt + GRACE_MS, isCreator ? "1" : "0",
    )) as number;

    if (code === -1) return { ok: false, reason: "not_found" };
    if (code === -2) return { ok: false, reason: "locked" };
    if (code === -3) return { ok: false, reason: "full" };
    if (code === -4) return { ok: false, reason: "name_taken" };
    // a returning member keeps the name they first joined with
    const name = code === 0 ? ((await this.memberName(id, userId)) ?? args.name) : args.name;
    return { ok: true, role, userId, name, expiresAt };
  }

  // Adds time to a room, up to the overall cap. Returns the old and new expiry.
  async extend(id: string, minutes: number): Promise<{ ok: true; previous: number; expiresAt: number } | { ok: false; reason: "not_found" | "max_reached" }> {
    const k = keys(id);
    const data = await this.redis.hgetall(k.room);
    const previous = Number(data.expiresAt);
    if (!data.name || previous <= Date.now()) return { ok: false, reason: "not_found" };

    const expiresAt = Math.min(previous + minutes * 60_000, Number(data.createdAt) + MAX_ROOM_MINUTES * 60_000);
    if (expiresAt <= previous) return { ok: false, reason: "max_reached" };

    const keepUntil = expiresAt + GRACE_MS;
    await this.redis
      .multi()
      .hset(k.room, "expiresAt", String(expiresAt))
      .pexpireat(k.room, keepUntil)
      .pexpireat(k.members, keepUntil)
      .pexpireat(k.names, keepUntil)
      .pexpireat(k.msgs, keepUntil)
      .exec();
    return { ok: true, previous, expiresAt };
  }

  // Removes everything stored for a room once it has closed.
  async destroy(id: string): Promise<void> {
    const k = keys(id);
    await this.redis.del(k.room, k.members, k.names, k.msgs);
  }

  async isMember(id: string, userId: string): Promise<boolean> {
    return (await this.redis.hexists(keys(id).members, userId)) === 1;
  }

  async memberName(id: string, userId: string): Promise<string | null> {
    const raw = await this.redis.hget(keys(id).members, userId);
    return raw ? (JSON.parse(raw) as { name: string }).name : null;
  }

  // Appends a message. A retry with the same clientMsgId returns the original
  // message id instead of creating a duplicate.
  async addMessage(id: string, msg: { userId: string; name: string; text: string; clientMsgId: string }): Promise<{ message: ChatMessage; duplicate: boolean }> {
    const k = keys(id);
    const ts = Date.now();
    const dedupeKey = `${k.room}:dedupe:${msg.clientMsgId}`;

    const claimed = await this.redis.set(dedupeKey, "pending", "EX", DEDUPE_SECONDS, "NX");
    if (!claimed) {
      const existingId = await this.redis.get(dedupeKey);
      return { message: { id: existingId ?? "", userId: msg.userId, name: msg.name, text: msg.text, ts }, duplicate: true };
    }

    const msgId = (await this.redis.xadd(
      k.msgs, "MAXLEN", "~", STREAM_MAX_LEN, "*",
      "userId", msg.userId, "name", msg.name, "text", msg.text, "ts", String(ts),
    )) as string;
    await this.redis.set(dedupeKey, msgId, "EX", DEDUPE_SECONDS);

    const expiresAt = Number(await this.redis.hget(k.room, "expiresAt"));
    if (expiresAt) await this.redis.pexpireat(k.msgs, expiresAt + GRACE_MS);

    return { message: { id: msgId, userId: msg.userId, name: msg.name, text: msg.text, ts }, duplicate: false };
  }

  // Most recent messages, oldest first.
  async history(id: string, limit = 50): Promise<ChatMessage[]> {
    const rows = await this.redis.xrevrange(keys(id).msgs, "+", "-", "COUNT", limit);
    return rows.reverse().map(([msgId, fields]) => {
      const f: Record<string, string> = {};
      for (let i = 0; i < fields.length; i += 2) f[fields[i] as string] = fields[i + 1] as string;
      return { id: msgId, userId: f.userId ?? "", name: f.name ?? "", text: f.text ?? "", ts: Number(f.ts) };
    });
  }
}

interface JoinCommand {
  joinRoom(...args: (string | number)[]): Promise<number>;
}
