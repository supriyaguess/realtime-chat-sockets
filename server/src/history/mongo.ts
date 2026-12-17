import { MongoClient, type Collection } from "mongodb";
import type { ChatMessage } from "../rooms/store.js";

export interface StoredMessage extends ChatMessage {
  roomId: string;
  // MongoDB deletes the document itself once this time passes
  expireAt: Date;
}

// Messages are kept a little past the room's end so a summary can still be built.
export const RETENTION_AFTER_EXPIRY_MS = 15 * 60_000;

// Connects on first use, so a database that is down at start-up only delays
// the queue worker (which retries) instead of stopping the whole server.
export class HistoryDb {
  private client: MongoClient;
  private collection?: Promise<Collection<StoredMessage>>;

  constructor(url: string) {
    this.client = new MongoClient(url, { serverSelectionTimeoutMS: 5000 });
  }

  private messages() {
    this.collection ??= this.client
      .connect()
      .then(async () => {
        const col = this.client.db().collection<StoredMessage>("messages");
        await col.createIndex({ roomId: 1, id: 1 }, { unique: true });
        await col.createIndex({ roomId: 1, ts: 1 });
        await col.createIndex({ expireAt: 1 }, { expireAfterSeconds: 0 });
        return col;
      })
      .catch((err) => {
        this.collection = undefined; // try again on the next call
        throw err;
      });
    return this.collection;
  }

  // Upsert keyed by (roomId, id), so running the same job twice stores one copy.
  async save(msg: StoredMessage): Promise<void> {
    const col = await this.messages();
    await col.updateOne({ roomId: msg.roomId, id: msg.id }, { $setOnInsert: msg }, { upsert: true });
  }

  // Applies an edit or delete. If the message isn't saved yet this throws, so the
  // queue retries after the original write has gone through.
  async modify(roomId: string, id: string, patch: { text?: string; deleted?: boolean }): Promise<void> {
    const col = await this.messages();
    const set = patch.deleted ? { text: "", deleted: true } : { text: patch.text ?? "", edited: true };
    const res = await col.updateOne({ roomId, id }, { $set: set });
    if (res.matchedCount === 0) throw new Error("message not saved yet");
  }

  async list(roomId: string, opts: { before?: number; limit?: number } = {}): Promise<ChatMessage[]> {
    const col = await this.messages();
    const filter = opts.before ? { roomId, ts: { $lt: opts.before } } : { roomId };
    const rows = await col.find(filter, { projection: { _id: 0, roomId: 0, expireAt: 0 } }).sort({ ts: -1 }).limit(opts.limit ?? 50).toArray();
    return rows.reverse() as ChatMessage[];
  }

  // Every saved message of a room, oldest first (capped, for the transcript export).
  async all(roomId: string, limit = 5000): Promise<ChatMessage[]> {
    const col = await this.messages();
    const rows = await col.find({ roomId }, { projection: { _id: 0, roomId: 0, expireAt: 0 } }).sort({ ts: 1 }).limit(limit).toArray();
    return rows as ChatMessage[];
  }

  // The newest summary written by the Python worker.
  async latestSummary(roomId: string): Promise<{ text: string; messageCount: number; createdAt: number } | null> {
    await this.messages();
    const col = this.client.db().collection("summaries");
    const doc = await col.find({ roomId }).sort({ createdAt: -1 }).limit(1).next();
    return doc ? { text: doc.text as string, messageCount: doc.messageCount as number, createdAt: doc.createdAt as number } : null;
  }

  async close() {
    await this.client.close().catch(() => {});
  }
}
