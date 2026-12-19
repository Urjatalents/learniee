import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const DB_TIMEOUT_MS = 3000;

/**
 * GET /api/health
 *
 * Used by Caddy (active health check), Docker (container healthcheck) and
 * deploy.sh. Answers 200 `{ status: "ok" }` only when this app copy is up AND
 * can reach the database; otherwise 503. Public on purpose (no data, no
 * details in the answer; the reason is only written to the server log).
 */
export async function GET() {
  const headers = { "Cache-Control": "no-store" };

  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("database check timed out")), DB_TIMEOUT_MS);
    });

    try {
      await Promise.race([prisma.$queryRaw`SELECT 1`, timeout]);
    } finally {
      if (timer) clearTimeout(timer);
    }

    return NextResponse.json({ status: "ok" }, { headers });
  } catch (err) {
    console.error("Health check failed:", err);
    return NextResponse.json({ status: "unavailable" }, { status: 503, headers });
  }
}
