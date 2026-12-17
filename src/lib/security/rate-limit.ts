import { ApiError } from "@/lib/api/api-error";

type RateLimitBucket = { count: number; resetAt: number };
const buckets = new Map<string, RateLimitBucket>();
const MAX_BUCKETS = 5_000;

export function enforceRateLimit(
  request: Request,
  route: string,
  limit = 10,
  windowMs = 60_000,
) {
  const now = Date.now();
  const forwardedFor = request.headers.get("x-forwarded-for");
  const remoteAddress = forwardedFor?.split(",")[0]?.trim() || "unknown";
  const key = `${route}:${remoteAddress}`;
  let bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    if (buckets.size >= MAX_BUCKETS) {
      for (const [bucketKey, value] of buckets) {
        if (value.resetAt <= now) buckets.delete(bucketKey);
      }
      if (buckets.size >= MAX_BUCKETS) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey) buckets.delete(oldestKey);
      }
    }

    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }

  bucket.count += 1;
  if (bucket.count > limit) {
    throw new ApiError(429, "Too many requests. Try again shortly.", "RATE_LIMITED");
  }
}
