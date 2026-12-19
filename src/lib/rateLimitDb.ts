import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { clientIp } from "@/lib/rateLimit";

/**
 * Rate limiter whose counters live in the database, so all app containers
 * share them and a restart does not reset them (the in-memory one in
 * `rateLimit.ts` does neither). One atomic upsert per check.
 *
 * Fails OPEN: if the database call fails, the request is allowed and the
 * error is logged. Login must not go down because a counter could not be saved.
 */
export async function allowRequestDb(
  key: string,
  max: number,
  windowMs: number,
): Promise<boolean> {
  try {
    const rows = await prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
      VALUES (${key}, 1, now() + (${windowMs}::double precision) * interval '1 millisecond')
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "RateLimitBucket"."resetAt" <= now()
                       THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
        "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" <= now()
                         THEN now() + (${windowMs}::double precision) * interval '1 millisecond'
                         ELSE "RateLimitBucket"."resetAt" END
      RETURNING "count"
    `;

    // Occasional clean-up of expired rows (about 1 call in 50).
    if (Math.random() < 0.02) {
      prisma
        .$executeRaw`DELETE FROM "RateLimitBucket" WHERE "resetAt" < now() - interval '1 hour'`
        .catch(() => undefined);
    }

    return Number(rows[0]?.count ?? 1) <= max;
  } catch (err) {
    console.error("Rate limiter database error (allowing request):", err);
    return true;
  }
}

export const TOO_MANY_ATTEMPTS_MESSAGE = "Too many attempts. Please wait a minute and try again.";

/**
 * Standard check for an auth route: `perPerson` tries per minute for one
 * email / phone, and `perIp` per minute from one address (stops a bot that
 * rotates emails). Returns a 429 response to send back, or null when allowed.
 */
export async function authRateLimit(
  req: Request,
  route: string,
  person: string,
  options: { perPerson?: number; perIp?: number } = {},
): Promise<NextResponse | null> {
  const { perPerson = 5, perIp = 20 } = options;
  const windowMs = 60_000;
  const who = person.trim().toLowerCase().slice(0, 200);

  const okPerson = await allowRequestDb(`${route}:person:${who}`, perPerson, windowMs);
  const okIp = await allowRequestDb(`${route}:ip:${clientIp(req)}`, perIp, windowMs);

  if (okPerson && okIp) return null;

  return NextResponse.json(
    { error: TOO_MANY_ATTEMPTS_MESSAGE },
    { status: 429, headers: { "Retry-After": "60" } },
  );
}
