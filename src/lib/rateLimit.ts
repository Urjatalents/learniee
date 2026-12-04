/**
 * Small in-memory rate limiter. Best-effort protection for the SMS OTP
 * routes (SMS costs money and OTPs can be guessed). The counters live in
 * one server process: fine on a single Docker host; on serverless each
 * instance counts separately, so treat it as a speed bump, not a wall.
 */
interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

/** Returns true if the call is allowed, false once `max` calls were made inside `windowMs`. */
export function allowRequest(key: string, max: number, windowMs: number): boolean {
  const now = Date.now();

  if (buckets.size > 5000) {
    for (const [k, b] of buckets) {
      if (b.resetAt <= now) buckets.delete(k);
    }
  }

  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= max) return false;
  bucket.count += 1;
  return true;
}

/** Client IP behind Caddy / Vercel; "unknown" when no proxy header is present. */
export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}
