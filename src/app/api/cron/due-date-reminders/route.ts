import { NextResponse } from "next/server";
import { requireCronAuth } from "@/lib/cronAuth";

import { runDueDateReminderCheck } from "@/features/shared/server/dueDateReminder.service";
import { runGroupContinueSweep } from "@/features/shared/server/groupContinue.service";
import { runRenewalReminderSweep } from "@/features/shared/server/renewalReminder.service";

/**
 * GET /api/cron/due-date-reminders
 *
 * Daily sweep that notifies a Parent 5 days before their
 * Enrollment's `dueDate` (04-BUILD-PLAN-TIMELINE.md Week 4 /
 * MVP "Done" checklist item 8). Wired up as a Vercel Cron job (see
 * vercel.json) — like `/api/cron/enrollment-auto-lapse`, a 5-day
 * lead time has no need for tight cadence, so this runs once a day
 * and works unchanged on the Hobby plan.
 *
 * Auth: expects `Authorization: Bearer ${CRON_SECRET}`, same
 * convention as the other cron routes. Vercel sends this header
 * automatically on Vercel Cron-triggered requests once `CRON_SECRET`
 * is set in the project's environment variables — see
 * https://vercel.com/docs/cron-jobs/manage-cron-jobs#securing-cron-jobs.
 * Can also be triggered manually (e.g. `curl` with the same header)
 * for testing, or by an external scheduler if still on a plan/host
 * where Vercel Cron isn't available.
 */
export async function GET(req: Request) {
  try {
    const denied = requireCronAuth(req);
    if (denied) return denied;

    const result = await runDueDateReminderCheck();

    // Parent journey: renewal reminders at 7 / 5 / 2 days left + "cycle
    // ended". Isolated so a failure here never hides the due-date result.
    let renewal = null;
    try {
      renewal = await runRenewalReminderSweep();
    } catch (renewalError) {
      console.error("Renewal reminder sweep error:", renewalError);
    }

    // Group classes: "continue this group?" prompts
    // reminders for recurring groups. Isolated like the sweep above.
    let groupContinue = null;
    try {
      groupContinue = await runGroupContinueSweep();
    } catch (groupError) {
      console.error("Group continue sweep error:", groupError);
    }

    return NextResponse.json({ success: true, ...result, renewal, groupContinue });
  } catch (error) {
    console.error("Due-date reminder cron error:", error);

    return NextResponse.json(
      { error: "Failed to run due-date reminder job." },
      { status: 500 },
    );
  }
}
