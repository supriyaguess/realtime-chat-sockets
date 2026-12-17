import type { NextFunction, Request, Response } from "express";
import type { Redis } from "ioredis";
import { HttpError } from "./middleware.js";

// Counts hits in a fixed window. One script, so the counter and its expiry are set together.
const HIT_SCRIPT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return { n, redis.call('PTTL', KEYS[1]) }
`;

export interface Verdict {
  allowed: boolean;
  retryAfterMs: number;
}

const ALLOWED: Verdict = { allowed: true, retryAfterMs: 0 };
const REDIS_WAIT_MS = 300;

export class RateLimiter {
  constructor(private readonly redis: Redis, private readonly enabled: boolean) {
    this.redis.defineCommand("rateHit", { numberOfKeys: 1, lua: HIT_SCRIPT });
  }

  // If Redis is slow or down we let the request through: a limiter outage shouldn't take the chat down.
  async hit(key: string, limit: number, windowMs: number): Promise<Verdict> {
    if (!this.enabled) return ALLOWED;
    const call = (this.redis as unknown as { rateHit(k: string, w: number): Promise<[number, number]> }).rateHit(`rl:${key}`, windowMs);
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), REDIS_WAIT_MS));
    const result = await Promise.race([call.catch(() => null), timeout]);
    if (!result) return ALLOWED;
    const [count, ttl] = result;
    return count > limit ? { allowed: false, retryAfterMs: Math.max(ttl, 0) } : ALLOWED;
  }

  // Express middleware: answers 429 with a Retry-After header once the limit is passed.
  middleware(name: string, limit: number, windowMs: number, keyOf: (req: Request) => string = (req) => req.ip ?? "unknown") {
    return async (req: Request, res: Response, next: NextFunction) => {
      const verdict = await this.hit(`${name}:${keyOf(req)}`, limit, windowMs);
      if (verdict.allowed) return next();
      res.setHeader("Retry-After", String(Math.ceil(verdict.retryAfterMs / 1000)));
      next(new HttpError(429, "Too many requests, please slow down", "RATE_LIMITED"));
    };
  }
}
