import { NextResponse } from "next/server";

import { runEnrollmentChangeDeadlines } from "@/features/shared/server/enrollmentApproval/timeout";
import { runGroupWaitlistSweep } from "@/features/shared/server/groupWaitlist.service";
import { requireCronAuth } from "@/lib/cronAuth";

/**
 * GET /api/cron/enrollment-change-deadlines
 *
 * Every 15 minutes (Docker `scheduler`): cancels and refunds, in full and
 * instantly to the Parent's Wallet, any enrollment where
 *   - the Teacher opened "Discuss a change" and did not submit a new date and
 *     time within 48 hours, or
 *   - the Parent did not Accept or Decline the proposal within 48 hours.
 * Also moves every group waitlist along (expires lapsed seat offers, offers free
 * seats to the next parent in line) — it rides on this 15-minute slot so no new
 * scheduler line is needed. Idempotent. The daily `enrollment-auto-lapse` route still runs the older
 * approval-timeout rules.
 *
 * Auth: `Authorization: Bearer ${CRON_SECRET}` (fails closed).
 */
export async function GET(req: Request) {
  try {
    const denied = requireCronAuth(req);
    if (denied) return denied;

    const result = await runEnrollmentChangeDeadlines();

    // Group waitlist (Patch 4C): its own try/catch so it can never fail the job above.
    let waitlist: { courses: number } | null = null;

    try {
      waitlist = await runGroupWaitlistSweep();
    } catch (error) {
      console.error("Group waitlist sweep error:", error);
    }

    return NextResponse.json({ success: true, ...result, groupWaitlist: waitlist });
  } catch (error) {
    console.error("Enrollment change deadlines cron error:", error);

    return NextResponse.json(
      { error: "Failed to run the enrollment change deadlines job." },
      { status: 500 },
    );
  }
}
