import { NextResponse } from "next/server";
import { requireCronAuth } from "@/lib/cronAuth";

import { runEnrollmentAutoLapse } from "@/features/shared/server/enrollmentAutoLapse.service";
import { runEnrollmentApprovalTimeout } from "@/features/shared/server/enrollmentApproval/timeout";

/**
 * GET /api/cron/enrollment-auto-lapse
 *
 * Daily sweep that flips any `ACTIVE` Enrollment with no class
 * conducted in the last 45 days to `LAPSED` (resolves
 * 06-OPEN-DECISIONS.md #27). Wired up as a Vercel Cron job (see
 * vercel.json) — unlike the 5-minute session-reminders cron, a
 * 45-day threshold has no need for tight cadence, so this runs once
 * a day and works unchanged on the Hobby plan.
 *
 * Auth: expects `Authorization: Bearer ${CRON_SECRET}`, same
 * convention as `/api/cron/session-reminders`. Vercel sends this
 * header automatically on Vercel Cron-triggered requests once
 * `CRON_SECRET` is set in the project's environment variables — see
 * https://vercel.com/docs/cron-jobs/manage-cron-jobs#securing-cron-jobs.
 * Can also be triggered manually (e.g. `curl` with the same header)
 * for testing, or by an external scheduler if still on a plan/host
 * where Vercel Cron isn't available.
 */
export async function GET(req: Request) {
  try {
    const denied = requireCronAuth(req);
    if (denied) return denied;

    const result = await runEnrollmentAutoLapse();

    // Same daily slot: refund paid enrollments nobody approved in time
    // (instant, full Wallet credit). Its own try/catch so a failure here
    // never hides the auto-lapse result.
    let approvalTimeout: Awaited<ReturnType<typeof runEnrollmentApprovalTimeout>> | null = null;

    try {
      approvalTimeout = await runEnrollmentApprovalTimeout();
    } catch (err) {
      console.error("Enrollment approval timeout sweep error:", err);
    }

    return NextResponse.json({ success: true, ...result, approvalTimeout });
  } catch (error) {
    console.error("Enrollment auto-lapse cron error:", error);

    return NextResponse.json(
      { error: "Failed to run enrollment auto-lapse job." },
      { status: 500 },
    );
  }
}
