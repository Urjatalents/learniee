import Link from "next/link";

import { subjectTheme } from "@/features/parent/components/my-classes/pdClassesUi";
import { PD_BTN_PRI_SM, PD_BTN_SEC_SM } from "@/features/parent/components/courses/pdUi";
import { addTally, emptyTally } from "@/features/parent/utils/classProgress";
import { whenLabel } from "@/features/parent/components/home/homeLogic";
import type { TeacherClassSummary } from "@/features/teacher/types/myClasses";
import { SESSION_POLICY } from "@/lib/platformConfig";
import SessionRing from "./SessionRing";
import { TD_CARD } from "./TeacherUi";

/**
 * Top of the class list: the next class coming up, plus one session tracker
 * for all individual classes.
 */
export default function ClassesOverview({
  classes,
  now,
  showTracker = true,
}: {
  classes: TeacherClassSummary[];
  now: Date;
  /** Off for group classes: each row has its own tracker. */
  showTracker?: boolean;
}) {
  const tally = classes.reduce((sum, c) => addTally(sum, c.tally), emptyTally());

  // ISO strings sort by time.
  const next = classes
    .flatMap((c) => c.upcoming.map((slot) => ({ course: c, slot })))
    .sort((a, b) => a.slot.startsAt.localeCompare(b.slot.startsAt))[0];

  const startsAt = next ? new Date(next.slot.startsAt) : null;
  const live =
    next && startsAt
      ? now.getTime() >= startsAt.getTime() - SESSION_POLICY.joinOpensMinutesBefore * 60_000 &&
        now.getTime() <= new Date(next.slot.endsAt).getTime()
      : false;

  return (
    <div className="mb-4 flex items-stretch gap-4 max-[560px]:flex-col">
      {showTracker && (
        <div className="flex shrink-0 items-center justify-center px-2">
          <SessionRing
            tally={tally}
            color={subjectTheme(next?.course.subject ?? classes[0]?.subject).color}
          />
        </div>
      )}

      <div className={`${TD_CARD} flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3 px-[18px] py-4`}>
        {next && startsAt ? (
          <>
            <div className="flex min-w-0 flex-col gap-0.5">
              <small className="text-xs text-pd-ink3">{live ? "Live now" : "Upcoming class"}</small>
              <b className="text-[15px] font-semibold text-pd-ink">
                {next.course.courseTitle ?? "Untitled course"}
              </b>
              <span className="text-[13px] text-pd-ink3">
                <b className="font-semibold text-pd-brand">{whenLabel(startsAt, now)}</b>
                {" · "}
                {next.slot.studentName ??
                  `${next.slot.studentCount} ${next.slot.studentCount === 1 ? "student" : "students"}`}
              </span>
            </div>

            <div className="flex gap-2">
              <Link
                href={`/teacher/classes/${next.slot.sessionId}/start`}
                className={live ? PD_BTN_PRI_SM : PD_BTN_SEC_SM}
              >
                {live ? "Start / Join class" : "Open class"}
              </Link>
              {!live && (
                <Link href={`/teacher/classes/${next.slot.sessionId}/reschedule`} className={PD_BTN_SEC_SM}>
                  Reschedule
                </Link>
              )}
            </div>
          </>
        ) : (
          <p className="text-sm text-pd-ink3">No upcoming classes.</p>
        )}
      </div>
    </div>
  );
}
