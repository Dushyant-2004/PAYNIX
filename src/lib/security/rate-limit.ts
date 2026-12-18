import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { ApiError } from "@/lib/api/api-error";
import { isDuplicateKeyError } from "@/lib/api/request";
import { connectToDatabase } from "@/lib/db/mongodb";
import { RateLimitModel } from "@/lib/db/models/rate-limit.model";
import { getEnvironment } from "@/lib/validation/env";

export interface RateLimitStore {
  increment(key: string, windowMs: number, now: number): Promise<number>;
}

export interface RateLimitOptions {
  skipUnknownIp?: boolean;
}

type MemoryBucket = { count: number; resetAt: number };
const memoryBuckets = new Map<string, MemoryBucket>();
const MAX_MEMORY_BUCKETS = 5_000;

export const memoryRateLimitStore: RateLimitStore = {
  async increment(key, windowMs, now) {
    let bucket = memoryBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      if (memoryBuckets.size >= MAX_MEMORY_BUCKETS) {
        for (const [bucketKey, value] of memoryBuckets) {
          if (value.resetAt <= now) memoryBuckets.delete(bucketKey);
        }
        if (memoryBuckets.size >= MAX_MEMORY_BUCKETS) {
          const oldestKey = memoryBuckets.keys().next().value;
          if (oldestKey) memoryBuckets.delete(oldestKey);
        }
      }
      bucket = { count: 0, resetAt: now + windowMs };
      memoryBuckets.set(key, bucket);
    }
    bucket.count += 1;
    return bucket.count;
  },
};

// Shared across instances via MongoDB. TTL index cleans expired buckets.
const mongoRateLimitStore: RateLimitStore = {
  async increment(key, windowMs, now) {
    await connectToDatabase();
    const nowDate = new Date(now);
    const resetAt = new Date(now + windowMs);
    const pipeline = [
      {
        $set: {
          count: {
            $cond: [
              { $gt: ["$resetAt", nowDate] },
              { $add: [{ $ifNull: ["$count", 0] }, 1] },
              1,
            ],
          },
          resetAt: { $cond: [{ $gt: ["$resetAt", nowDate] }, "$resetAt", resetAt] },
          expiresAt: { $cond: [{ $gt: ["$resetAt", nowDate] }, "$expiresAt", resetAt] },
        },
      },
    ];

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const doc = await RateLimitModel.findOneAndUpdate(
          { _id: key },
          pipeline,
          {
            upsert: true,
            returnDocument: "after",
            setDefaultsOnInsert: false,
            updatePipeline: true,
          },
        ).lean();
        return doc?.count ?? 1;
      } catch (error) {
        if (!isDuplicateKeyError(error) || attempt === 1) throw error;
      }
    }
    return Number.MAX_SAFE_INTEGER;
  },
};

let activeStore: RateLimitStore = mongoRateLimitStore;

export function setRateLimitStore(store: RateLimitStore) {
  activeStore = store;
}

export function resetRateLimitStore() {
  activeStore = mongoRateLimitStore;
  memoryBuckets.clear();
}

export function getClientIp(request: Request) {
  const rawHops = Number(getEnvironment().TRUSTED_PROXY_HOPS);
  const trustedHops = Number.isInteger(rawHops) && rawHops > 0 && rawHops <= 10 ? rawHops : 0;
  if (trustedHops === 0) return "unknown";

  const forwardedFor = request.headers.get("x-forwarded-for");
  if (!forwardedFor || forwardedFor.length > 512) return "unknown";
  const chain = forwardedFor.split(",").map((part) => part.trim());
  if (
    chain.length < trustedHops ||
    chain.length > trustedHops + 1 ||
    chain.length > 11 ||
    chain.some((part) => !part || part.length > 45 || isIP(part) === 0) ||
    new Set(chain.map((part) => part.toLowerCase())).size !== chain.length
  ) {
    return "unknown";
  }
  const candidate = chain[chain.length - trustedHops];
  if (!candidate) return "unknown";
  return candidate.toLowerCase();
}

function hashSubject(route: string, subject: string) {
  const normalized = subject.trim().toLowerCase().slice(0, 254);
  return createHash("sha256")
    .update(`${getEnvironment().SESSION_SECRET}:rate-limit:${route}:${normalized}`)
    .digest("hex")
    .slice(0, 32);
}

export async function enforceRateLimit(
  request: Request,
  route: string,
  limit = 10,
  windowMs = 60_000,
  subject?: string | string[],
  options: RateLimitOptions = {},
) {
  const now = Date.now();
  const clientIp = getClientIp(request);
  const subjects = (Array.isArray(subject) ? subject : [subject])
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0);
  if (clientIp === "unknown" && options.skipUnknownIp && subjects.length === 0) {
    throw new Error("A subject is required when the client IP is unknown.");
  }
  const keys =
    clientIp === "unknown" && options.skipUnknownIp ? [] : [`${route}:ip:${clientIp}`];
  for (const value of subjects) {
    keys.push(`${route}:subject:${hashSubject(route, value)}`);
  }

  for (const key of keys) {
    const count = await activeStore.increment(key, windowMs, now);
    if (count > limit) {
      throw new ApiError(429, "Too many requests. Try again shortly.", "RATE_LIMITED");
    }
  }
}
