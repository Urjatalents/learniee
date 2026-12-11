"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { Download, RefreshCw } from "lucide-react";

import {
  demoToEvent,
  downloadIcs,
  monthKeyOf,
  occurrenceToEvent,
  shiftMonth,
  type CalEvent,
} from "@/features/parent/components/calendar/calendarLogic";
import { usePdToast } from "@/features/parent/components/courses/usePdToast";
import { BTN_TXT } from "@/features/parent/components/home/HomeBits";
import HomeLearnerSwitcher from "@/features/parent/components/home/HomeLearnerSwitcher";
import { inKid, kidColor, type LearnerFilter } from "@/features/parent/components/home/homeLogic";
import { toHomeKids } from "@/features/parent/components/my-classes/pdClassesUi";
import { fetchParentCalendarMonth } from "@/features/parent/hooks/useCalendar";
import { useDemoBookings } from "@/features/parent/hooks/useDemoBookings";
import { useParentRescheduleRequests } from "@/features/parent/hooks/useRescheduleRequests";
import { useStudents } from "@/features/parent/hooks/useStudents";
import ErrorBanner from "@/features/shared/components/ErrorBanner";
import Planner from "@/features/shared/components/planner/Planner";
import { isPendingOnViewer } from "@/features/shared/utils/rescheduleStatus";

const SYNC_MONTHS_AHEAD = 2;

/**
 * Parent Calendar: every scheduled class and demo across the children in a
 * day / week / month / agenda planner, optionally filtered to one learner.
 */
export default function CalendarView() {
  const now = useMemo(() => new Date(), []);
  const [filter, setFilter] = useState<LearnerFilter>("all");
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState("");

  const { toast, toastNode } = usePdToast();
  const { students } = useStudents();
  const { bookings } = useDemoBookings();
  const { requests } = useParentRescheduleRequests();

  const kids = useMemo(() => toHomeKids(students), [students]);
  const needsResponse = requests.filter((r) => isPendingOnViewer(r, "PARENT")).length;
  const demos = useMemo(
    () => bookings.map(demoToEvent).filter((e): e is CalEvent => e !== null),
    [bookings],
  );
  const include = useCallback((e: CalEvent) => inKid(filter, e.studentId), [filter]);

  /** "Sync all": every upcoming class and demo from this month on, as one .ics file. */
  async function syncAll() {
    try {
      setSyncing(true);
      setSyncError("");

      const months = Array.from({ length: SYNC_MONTHS_AHEAD + 1 }, (_, i) =>
        shiftMonth(monthKeyOf(now), i),
      );
      const loaded = await Promise.all(months.map((mk) => fetchParentCalendarMonth(mk)));

      const upcoming = [...loaded.flat().map(occurrenceToEvent), ...bookings.map(demoToEvent)]
        .filter((e): e is CalEvent => e !== null)
        .filter((e) => e.state === "upcoming" && e.end.getTime() > Date.now())
        .filter((e) => inKid(filter, e.studentId))
        .sort((a, b) => a.start.getTime() - b.start.getTime());

      if (upcoming.length === 0) {
        toast("No upcoming classes to add yet");
        return;
      }

      downloadIcs(upcoming, "learniee-schedule.ics");
      toast("Calendar file downloaded");
    } catch (err) {
      setSyncError(err instanceof Error ? err.message : "Could not prepare the calendar file.");
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div>
      {kids.length > 0 && <HomeLearnerSwitcher kids={kids} active={filter} onSelect={setFilter} />}

      {needsResponse > 0 && (
        <Link
          href="/parent/calendar?tab=reschedule"
          className="mt-4 flex w-full items-center justify-between gap-2.5 rounded-[14px] bg-pd-amber-bg px-3.5 py-3 text-left text-[13px] font-semibold text-pd-amber"
        >
          <span className="flex items-center gap-2">
            <RefreshCw size={16} />
            {needsResponse} reschedule{needsResponse > 1 ? "s need" : " needs"} your response
          </span>
          <b className="font-semibold text-pd-brand-d">Respond</b>
        </Link>
      )}

      <Planner
        role="parent"
        toEvent={occurrenceToEvent}
        demos={demos}
        include={include}
        colorOf={(studentId) => kidColor(kids, studentId)}
      />

      {syncError && (
        <div className="mt-4">
          <ErrorBanner size="compact">{syncError}</ErrorBanner>
        </div>
      )}
      <button type="button" onClick={syncAll} disabled={syncing} className={`${BTN_TXT} mt-4 disabled:opacity-50`}>
        <Download size={14} />
        {syncing ? "Preparing…" : "Sync all to my calendar"}
      </button>

      {toastNode}
    </div>
  );
}
