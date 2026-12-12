import { NextResponse } from "next/server";

import { runEnrollmentChangeDeadlines } from "@/features/shared/server/enrollmentApproval/timeout";
import { sweepGroupWaitlists } from "@/features/shared/server/groupWaitlist.service";
import { requireCronAuth } from "@/lib/cronAuth";

/**
 * GET /api/cron/enrollment-change-deadlines
 *
 * Every 15 minutes (Docker `scheduler`): cancels and refunds, in full and
 * instantly to the Parent's Wallet, any enrollment where
 *   - the Teacher opened "Discuss a change" and did not submit a new date and
 *     time within 48 hours, or
 *   - the Parent did not Accept or Decline the proposal within 48 hours.
 * Idempotent. The daily `enrollment-auto-lapse` route still runs the older
 * approval-timeout rules.
 *
 * Auth: `Authorization: Bearer ${CRON_SECRET}` (fails closed).
 */
export async function GET(req: Request) {
  try {
    const denied = requireCronAuth(req);
    if (denied) return denied;

    const result = await runEnrollmentChangeDeadlines();

    // Group waitlists: expire old seat holds and offer freed seats.
    await sweepGroupWaitlists();

    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("Enrollment change deadlines cron error:", error);

    return NextResponse.json(
      { error: "Failed to run the enrollment change deadlines job." },
      { status: 500 },
    );
  }
}
