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

export interface ReplyPreview {
  id: string;
  name: string;
  text: string;
}

export interface ChatMessage {
  id: string;
  userId: string;
  name: string;
  text: string;
  ts: number;
  replyTo?: ReplyPreview;
  edited?: boolean;
  deleted?: boolean;
  // emoji -> ids of the people who used it
  reactions?: Record<string, string[]>;
}

export interface Member {
  userId: string;
  name: string;
  role: Role;
}

export type EditResult =
  | { ok: true; text: string; editedAt: number }
  | { ok: false; reason: "not_found" | "forbidden" | "deleted" };

export type JoinResult =
  | { ok: true; role: Role; userId: string; name: string; expiresAt: number; isNew: boolean }
  | { ok: false; reason: "not_found" | "locked" | "full" | "name_taken" | "bad_password" | "removed" };

const keys = (id: string) => ({
  room: `room:${id}`,
  members: `room:${id}:members`,
  names: `room:${id}:names`,
  msgs: `room:${id}:msgs`,
  // edits and deletions, as an overlay on the append-only stream
  mods: `room:${id}:mods`,
  // "<messageId>:<userId>" -> emoji
  reacts: `room:${id}:reacts`,
  // userId -> number of open connections
  online: `room:${id}:online`,
  // people the host removed, so the same session can't walk back in
  banned: `room:${id}:banned`,
});

// Every per-room key except the room hash itself.
const dataKeys = (id: string) => {
  const k = keys(id);
  return [k.members, k.names, k.msgs, k.mods, k.reacts, k.online, k.banned];
};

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

    if (args.existingUserId && (await this.redis.sismember(k.banned, args.existingUserId))) return { ok: false, reason: "removed" };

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
    return { ok: true, role, userId, name, expiresAt, isNew: code === 1 };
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
    const tx = this.redis
      .multi()
      .hset(k.room, "expiresAt", String(expiresAt))
      .pexpireat(k.room, keepUntil);
    for (const key of dataKeys(id)) tx.pexpireat(key, keepUntil);
    await tx.exec();
    return { ok: true, previous, expiresAt };
  }

  // Host controls. A removed person's token stops working because membership is checked on connect.
  async kick(id: string, userId: string): Promise<{ ok: true; name: string } | { ok: false; reason: "not_found" | "forbidden" }> {
    const k = keys(id);
    const raw = await this.redis.hget(k.members, userId);
    if (!raw) return { ok: false, reason: "not_found" };
    const member = JSON.parse(raw) as { name: string; role: Role };
    if (member.role === "creator") return { ok: false, reason: "forbidden" };
    await this.redis.multi().hdel(k.members, userId).hdel(k.names, member.name.toLowerCase()).hdel(k.online, userId).sadd(k.banned, userId).exec();
    await this.keepAlive(id, k.banned);
    return { ok: true, name: member.name };
  }

  // A locked room keeps its members but accepts nobody new.
  async setLocked(id: string, locked: boolean): Promise<boolean> {
    if (!(await this.redis.exists(keys(id).room))) return false;
    await this.redis.hset(keys(id).room, "locked", locked ? "1" : "0");
    return true;
  }

  // Removes everything stored for a room once it has closed.
  async destroy(id: string): Promise<void> {
    await this.redis.del(keys(id).room, ...dataKeys(id));
  }

  async isMember(id: string, userId: string): Promise<boolean> {
    return (await this.redis.hexists(keys(id).members, userId)) === 1;
  }

  async memberName(id: string, userId: string): Promise<string | null> {
    const raw = await this.redis.hget(keys(id).members, userId);
    return raw ? (JSON.parse(raw) as { name: string }).name : null;
  }

  // Keeps a per-room key alive exactly as long as the room.
  private async keepAlive(id: string, ...targets: string[]) {
    const expiresAt = Number(await this.redis.hget(keys(id).room, "expiresAt"));
    if (!expiresAt) return;
    await Promise.all(targets.map((key) => this.redis.pexpireat(key, expiresAt + GRACE_MS)));
  }

  // Appends a message. A retry with the same clientMsgId returns the original
  // message id instead of creating a duplicate.
  async addMessage(id: string, msg: { userId: string; name: string; text: string; clientMsgId: string; replyTo?: string }): Promise<{ message: ChatMessage; duplicate: boolean }> {
    const k = keys(id);
    const ts = Date.now();
    const dedupeKey = `${k.room}:dedupe:${msg.clientMsgId}`;

    const claimed = await this.redis.set(dedupeKey, "pending", "EX", DEDUPE_SECONDS, "NX");
    if (!claimed) {
      const existingId = await this.redis.get(dedupeKey);
      return { message: { id: existingId ?? "", userId: msg.userId, name: msg.name, text: msg.text, ts }, duplicate: true };
    }

    // keep a small copy of the replied-to message, so the reply reads well on its own
    const parent = msg.replyTo ? await this.getMessage(id, msg.replyTo) : null;
    const replyTo: ReplyPreview | undefined = parent && !parent.deleted ? { id: parent.id, name: parent.name, text: parent.text.slice(0, 120) } : undefined;

    const fields = ["userId", msg.userId, "name", msg.name, "text", msg.text, "ts", String(ts)];
    if (replyTo) fields.push("replyId", replyTo.id, "replyName", replyTo.name, "replyText", replyTo.text);

    const msgId = (await this.redis.xadd(k.msgs, "MAXLEN", "~", STREAM_MAX_LEN, "*", ...fields)) as string;
    await this.redis.set(dedupeKey, msgId, "EX", DEDUPE_SECONDS);
    await this.keepAlive(id, k.msgs);

    return { message: { id: msgId, userId: msg.userId, name: msg.name, text: msg.text, ts, ...(replyTo && { replyTo }) }, duplicate: false };
  }

  async getMessage(id: string, msgId: string): Promise<ChatMessage | null> {
    const rows = await this.redis.xrange(keys(id).msgs, msgId, msgId);
    const row = rows[0];
    if (!row) return null;
    const [message] = await this.withOverlay(id, [parseEntry(row)]);
    return message ?? null;
  }

  // Edits the text of your own message.
  async editMessage(id: string, userId: string, msgId: string, text: string): Promise<EditResult> {
    const msg = await this.getMessage(id, msgId);
    if (!msg) return { ok: false, reason: "not_found" };
    if (msg.userId !== userId) return { ok: false, reason: "forbidden" };
    if (msg.deleted) return { ok: false, reason: "deleted" };

    const editedAt = Date.now();
    const k = keys(id);
    await this.redis.hset(k.mods, msgId, JSON.stringify({ text, editedAt }));
    await this.keepAlive(id, k.mods);
    return { ok: true, text, editedAt };
  }

  // The author can delete their message; the host can delete anyone's.
  async deleteMessage(id: string, actor: { userId: string; role: Role }, msgId: string): Promise<{ ok: true } | { ok: false; reason: "not_found" | "forbidden" }> {
    const msg = await this.getMessage(id, msgId);
    if (!msg) return { ok: false, reason: "not_found" };
    if (msg.userId !== actor.userId && actor.role !== "creator") return { ok: false, reason: "forbidden" };

    const k = keys(id);
    await this.redis.multi().hset(k.mods, msgId, JSON.stringify({ deleted: true })).hdel(k.reacts, ...(await this.reactionFields(id, msgId))).exec();
    await this.keepAlive(id, k.mods);
    return { ok: true };
  }

  private async reactionFields(id: string, msgId: string): Promise<string[]> {
    const all = await this.redis.hkeys(keys(id).reacts);
    const mine = all.filter((f) => f.startsWith(`${msgId}:`));
    // HDEL needs at least one field, a dummy one is harmless
    return mine.length ? mine : [`${msgId}:none`];
  }

  // One reaction per person per message. Passing null removes it.
  async setReaction(id: string, userId: string, msgId: string, emoji: string | null): Promise<Record<string, string[]> | null> {
    const msg = await this.getMessage(id, msgId);
    if (!msg || msg.deleted) return null;

    const k = keys(id);
    if (emoji) await this.redis.hset(k.reacts, `${msgId}:${userId}`, emoji);
    else await this.redis.hdel(k.reacts, `${msgId}:${userId}`);
    await this.keepAlive(id, k.reacts);

    const [message] = await this.withOverlay(id, [msg]);
    return message?.reactions ?? {};
  }

  // Applies edits, deletions and reactions to messages read from the stream.
  private async withOverlay(id: string, messages: ChatMessage[]): Promise<ChatMessage[]> {
    if (!messages.length) return messages;
    const k = keys(id);
    const [mods, reacts] = await Promise.all([this.redis.hmget(k.mods, ...messages.map((m) => m.id)), this.redis.hgetall(k.reacts)]);

    const byMessage = new Map<string, Record<string, string[]>>();
    for (const [field, emoji] of Object.entries(reacts)) {
      const [msgId, userId] = field.split(":") as [string, string];
      const groups = byMessage.get(msgId) ?? {};
      (groups[emoji] ??= []).push(userId);
      byMessage.set(msgId, groups);
    }

    return messages.map((m, i) => {
      const mod = mods[i] ? (JSON.parse(mods[i] as string) as { text?: string; editedAt?: number; deleted?: boolean }) : null;
      const reactions = byMessage.get(m.id);
      if (mod?.deleted) return { ...m, text: "", deleted: true, replyTo: undefined };
      return { ...m, ...(mod?.text !== undefined && { text: mod.text, edited: true }), ...(reactions && { reactions }) };
    });
  }

  // Recent messages, oldest first. With `afterId` it returns what came after that message instead.
  async history(id: string, opts: { limit?: number; afterId?: string } = {}): Promise<ChatMessage[]> {
    const k = keys(id);
    const rows = opts.afterId
      ? await this.redis.xrange(k.msgs, `(${opts.afterId}`, "+", "COUNT", opts.limit ?? 500)
      : (await this.redis.xrevrange(k.msgs, "+", "-", "COUNT", opts.limit ?? 50)).reverse();
    return this.withOverlay(id, rows.map(parseEntry));
  }

  async members(id: string): Promise<Member[]> {
    const raw = await this.redis.hgetall(keys(id).members);
    return Object.entries(raw).map(([userId, json]) => {
      const m = JSON.parse(json) as { name: string; role: Role };
      return { userId, name: m.name, role: m.role };
    });
  }

  // Presence counts open connections per person, so two tabs don't look like two joins.
  async connected(id: string, userId: string): Promise<number> {
    const count = await this.redis.hincrby(keys(id).online, userId, 1);
    await this.keepAlive(id, keys(id).online);
    return count;
  }

  async disconnected(id: string, userId: string): Promise<number> {
    const k = keys(id).online;
    const count = await this.redis.hincrby(k, userId, -1);
    if (count <= 0) await this.redis.hdel(k, userId);
    return Math.max(0, count);
  }

  async online(id: string): Promise<string[]> {
    return this.redis.hkeys(keys(id).online);
  }
}

type StreamEntry = [string, string[]];

const parseEntry = ([msgId, fields]: StreamEntry): ChatMessage => {
  const f: Record<string, string> = {};
  for (let i = 0; i < fields.length; i += 2) f[fields[i] as string] = fields[i + 1] as string;
  return {
    id: msgId,
    userId: f.userId ?? "",
    name: f.name ?? "",
    text: f.text ?? "",
    ts: Number(f.ts),
    ...(f.replyId && { replyTo: { id: f.replyId, name: f.replyName ?? "", text: f.replyText ?? "" } }),
  };
};

interface JoinCommand {
  joinRoom(...args: (string | number)[]): Promise<number>;
}
