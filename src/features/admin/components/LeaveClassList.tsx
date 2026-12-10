import { adminTag } from "@/features/admin/components/ui/adminStyles";
import type { AdminLeaveClass } from "@/features/admin/hooks/useLeaveRequests";
import { formatLeaveDay } from "@/features/admin/utils/leaveDates";
import { formatPlatformTime } from "@/lib/platformTime";

function when(startsAt: string | null, date: string) {
  return startsAt ? formatPlatformTime(new Date(startsAt), true) : formatLeaveDay(date);
}

function newDateText(item: AdminLeaveClass) {
  if (item.outcome === "PICK_DATE") return "Pending: parent picks a new date (same time)";
  if (item.outcome === "NO_SLOT") return "No free slot (will be excused)";
  if (item.outcome === "TOO_SOON") return "Can't be moved (starts in under 4 hours)";

  return item.newStartsAt ? formatPlatformTime(new Date(item.newStartsAt), true) : "—";
}

/** Patch 8: each class a pending leave touches, with its new date and 45-day fit. */
export default function LeaveClassList({ classes }: { classes: AdminLeaveClass[] | null }) {
  if (!classes) {
    return <p className="text-[13px] text-pd-ink3">Couldn&apos;t load the class list. Refresh to try again.</p>;
  }

  if (classes.length === 0) {
    return <p className="text-[13px] text-pd-ink3">No classes are affected by these dates.</p>;
  }

  return (
    <section>
      <h4 className="mb-1.5 text-xs font-semibold text-pd-ink3">Affected classes ({classes.length})</h4>

      <ul className="flex flex-col gap-2">
        {classes.map((item) => (
          <li key={item.sessionId} className="rounded-xl border border-black/10 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[14px] font-semibold">
                {item.subject} · {item.studentName}
              </span>
              <span className="flex flex-wrap gap-1.5">
                {item.alreadyRescheduled && (
                  <span className={adminTag("amber")}>Already rescheduled</span>
                )}
                {item.fitsInWindow === true && <span className={adminTag("green")}>Fits in 45 days</span>}
                {item.fitsInWindow === false && (
                  <span className={adminTag("red")}>
                    {item.outcome === "NO_SLOT" ? "Doesn't fit in 45 days" : "Past day 45"}
                  </span>
                )}
              </span>
            </div>

            <p className="mt-1 text-[13px]">
              {when(item.originalStartsAt, item.originalDate)} → <b>{newDateText(item)}</b>
            </p>

            {item.windowEndDate && (
              <p className="text-xs text-pd-ink3">Day 45: {formatLeaveDay(item.windowEndDate)}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
