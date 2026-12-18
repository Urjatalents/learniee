"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { BookOpen, Users } from "lucide-react";

import ErrorBanner from "@/features/shared/components/ErrorBanner";
import { PD_BTN_PRI, PD_BTN_PRI_SM, PD_BTN_SEC_SM, PdEmpty } from "@/features/parent/components/courses/pdUi";
import { CLASS_ROW_COLS } from "@/features/parent/components/my-classes/PdClassRow";
import { SubjectGlyph, subjectTheme } from "@/features/parent/components/my-classes/pdClassesUi";
import { whenLabel, dayDiff } from "@/features/parent/components/home/homeLogic";
import { useTeacherClasses } from "@/features/teacher/hooks/useMyClasses";
import type { GroupStatus, TeacherClassSummary } from "@/features/teacher/types/myClasses";
import ClassesOverview from "./ClassesOverview";
import SessionRing from "./SessionRing";
import { TD_CARD } from "./TeacherUi";

const GROUP_STATUS: Record<GroupStatus, { label: string; className: string }> = {
  OPENING_SOON: { label: "Opening soon", className: "bg-slate-100 text-slate-600" },
  REGISTRATION: { label: "Registration", className: "bg-blue-100 text-blue-700" },
  STARTING_SOON: { label: "Starting soon", className: "bg-violet-100 text-violet-700" },
  ONGOING: { label: "Ongoing", className: "bg-green-100 text-green-700" },
  CLOSING: { label: "Closing", className: "bg-amber-100 text-amber-700" },
  CLOSED: { label: "Closed", className: "bg-red-100 text-red-600" },
};

const ICON_BTN =
  "grid size-9 place-items-center rounded-full bg-pd-b50 text-pd-brand-d transition-colors hover:bg-pd-b100";

function ClassRow({
  c,
  now,
  onManageGroup,
}: {
  c: TeacherClassSummary;
  now: Date;
  onManageGroup?: (courseId: string) => void;
}) {
  const color = subjectTheme(c.subject).color;
  const next = c.nextSessionAt ? new Date(c.nextSessionAt) : null;
  const today = next ? dayDiff(next, now) === 0 : false;
  const pct = c.isGroup
    ? c.tally.total > 0
      ? Math.round((c.tally.done / c.tally.total) * 100)
      : 0
    : c.averageProgressPercent;
  const status = c.groupStatus ? GROUP_STATUS[c.groupStatus] : null;
  const titleClass =
    "text-left text-[15px] font-semibold leading-[1.3] text-pd-ink after:absolute after:inset-0 after:content-['']";
  // A group class is one shared class: its Start / Join page opens straight
  // from the row, no need to open a student first. The page itself enforces
  // the window (Start opens 10 minutes before).
  const groupStartHref = c.isGroup && c.nextSessionId ? `/teacher/classes/${c.nextSessionId}/start` : null;
  const live = c.liveNowCount > 0;

  const row = (
    <article
      style={{ "--sc": color } as CSSProperties}
      className={`${CLASS_ROW_COLS} relative ${c.isGroup ? "min-w-0 flex-1" : "border-t border-pd-line first:border-t-0"} px-[18px] py-3.5 transition-colors hover:bg-[#faf9fe] max-[760px]:gap-y-3 max-[760px]:px-4`}
    >
      <SubjectGlyph
        subject={c.subject}
        className="absolute left-[18px] top-1/2 -translate-y-1/2 max-[760px]:left-4 max-[760px]:top-[26px] max-[760px]:translate-y-0"
      />

      <div className="flex min-w-0 flex-col gap-0.5 pl-[52px] max-[760px]:col-span-full max-[760px]:pr-[90px]">
        {onManageGroup && c.isGroup ? (
          <button type="button" onClick={() => onManageGroup(c.courseId)} className={titleClass}>
            {c.courseTitle ?? "Untitled course"}
          </button>
        ) : (
          <Link href={`/teacher/my-classes/${c.courseId}`} className={titleClass}>
            {c.courseTitle ?? "Untitled course"}
          </Link>
        )}
        <small className="text-[13px] text-pd-ink3">
          {c.isGroup && (
            <span className="mr-1.5 rounded-full bg-pd-bg px-2 py-0.5 text-[11px] font-semibold text-pd-brand">
              Group class
            </span>
          )}
          {c.isGroup && c.groupMaxStudents
            ? `${c.activeStudentCount} of ${c.groupMaxStudents} seats filled · ${c.studentCount} total`
            : `${c.activeStudentCount} active · ${c.studentCount} total`}
          {c.liveNowCount > 0 && (
            <span className="font-semibold text-pd-green">
              {c.isGroup ? " · Live now" : ` · ${c.liveNowCount} live now`}
            </span>
          )}
        </small>
      </div>

      <div className="flex min-w-0 flex-col gap-[3px] max-[760px]:col-start-1">
        <small className="text-xs text-pd-ink3">Next class</small>
        <b className={`text-sm font-semibold ${today ? "text-pd-brand" : ""}`}>{next ? whenLabel(next, now) : "—"}</b>
        {groupStartHref && (
          <Link
            href={groupStartHref}
            className={`${live ? PD_BTN_PRI_SM : PD_BTN_SEC_SM} relative z-[2] mt-1 w-fit`}
          >
            {live ? "Start / Join class" : "Open class"}
          </Link>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-[3px] max-[760px]:col-start-2">
        <small className="text-xs text-pd-ink3">{c.isGroup ? "Class progress" : "Average cycle progress"}</small>
        <div className="h-[5px] overflow-hidden rounded-full" style={{ background: `color-mix(in srgb, ${color} 16%, #fff)` }}>
          <i className="block h-full rounded-[inherit]" style={{ width: `${pct}%`, background: color }} />
        </div>
        <small className="text-xs text-pd-ink3">{pct}%</small>
      </div>

      <div className="relative z-[2] flex min-w-0 flex-wrap items-center justify-end gap-2 max-[760px]:absolute max-[760px]:right-2.5 max-[760px]:top-2.5">
        {c.isGroup ? (
          <>
            {onManageGroup && (
              <button
                type="button"
                title="Homework, resources & announcements"
                aria-label="Homework, resources and announcements"
                className={ICON_BTN}
                onClick={() => onManageGroup(c.courseId)}
              >
                <BookOpen size={16} />
              </button>
            )}
            <Link
              href={`/teacher/my-classes?tab=students&course=${c.courseId}`}
              title="Students"
              aria-label="Students"
              className={ICON_BTN}
            >
              <Users size={16} />
            </Link>
          </>
        ) : (
          <Link href={`/teacher/my-classes?tab=students&course=${c.courseId}`} className={PD_BTN_SEC_SM}>
            Students
          </Link>
        )}
      </div>
    </article>
  );

  if (!c.isGroup) return row;

  return (
    <div className="flex items-center border-t border-pd-line first:border-t-0 max-[760px]:flex-col max-[760px]:items-stretch">
      <div className="flex w-[124px] shrink-0 flex-col items-center gap-1.5 py-3 pl-2 max-[760px]:w-full max-[760px]:pb-0">
        <SessionRing tally={c.tally} color={color} />
        {status && (
          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${status.className}`}>
            {status.label}
          </span>
        )}
      </div>
      {row}
    </div>
  );
}

/**
 * My classes > Classes / Group classes: one row per course with next class
 * and average progress. Group courses are listed apart from individual ones.
 */
export default function ClassesTab({
  groupOnly = false,
  onManageGroup,
}: {
  groupOnly?: boolean;
  onManageGroup?: (courseId: string) => void;
}) {
  const { classes: allClasses, loading, error } = useTeacherClasses();
  const classes = allClasses.filter((c) => c.isGroup === groupOnly);
  const now = new Date();

  return (
    <div className="mt-5">
      {error && <ErrorBanner>{error}</ErrorBanner>}

      {loading ? (
        <div aria-busy="true" aria-label="Loading" className="h-[220px] animate-pulse rounded-2xl bg-[#eeeaf7]" />
      ) : classes.length === 0 ? (
        <div className={TD_CARD}>
          <PdEmpty
            icon={BookOpen}
            title={groupOnly ? "No group classes yet" : "No classes yet"}
            text={
              groupOnly
                ? "Group courses with enrolled students appear here."
                : "Courses with enrolled students appear here."
            }
            action={
              groupOnly ? (
                <Link href="/teacher/course-management/new?type=group" className={PD_BTN_PRI}>
                  Create group class
                </Link>
              ) : undefined
            }
          />
        </div>
      ) : (
        <>
          <ClassesOverview classes={classes} now={now} showTracker={!groupOnly} />
          <div className={TD_CARD}>
            <div className="flex border-b border-pd-line bg-pd-bg max-[760px]:hidden">
              {groupOnly && (
                <span className="w-[124px] shrink-0 py-2.5 text-center text-xs font-semibold text-pd-ink3">
                  Sessions
                </span>
              )}
              <div className={`${CLASS_ROW_COLS} min-w-0 flex-1 px-[18px] py-2.5 text-xs font-semibold text-pd-ink3`}>
                <span>Course</span>
                <span>Next class</span>
                <span>Progress</span>
                <span />
              </div>
            </div>
            {classes.map((c) => (
              <ClassRow key={c.courseId} c={c} now={now} onManageGroup={onManageGroup} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
