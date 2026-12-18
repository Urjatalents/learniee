"use client";

import { useMemo, useState } from "react";
import { ClipboardList, Plus } from "lucide-react";

import ErrorBanner from "@/features/shared/components/ErrorBanner";
import HomeworkDueBadge from "@/features/shared/components/HomeworkDueBadge";
import HomeworkGroupedList from "@/features/shared/components/HomeworkGroupedList";
import HomeworkTabs from "@/features/shared/components/HomeworkTabs";
import { Tag } from "@/features/parent/components/home/HomeBits";
import { PD_BTN_PRI_SM, PD_BTN_SEC_SM, PdEmpty } from "@/features/parent/components/courses/pdUi";
import { ACTIVE_ENROLLMENT_STATUSES } from "@/features/shared/utils/enrollmentStatus";
import {
  countHomeworkByTab,
  groupHomework,
  type HomeworkTabKey,
} from "@/features/shared/utils/homeworkGroups";
import { useTeacherEnrollments } from "@/features/teacher/hooks/useEnrollments";
import {
  useHomeworkOverview,
  type HomeworkOverviewItem,
} from "@/features/teacher/hooks/useHomeworkOverview";
import AssignHomeworkDialog from "./AssignHomeworkDialog";
import ReviewHomeworkDialog from "./ReviewHomeworkDialog";
import { ActionBar, dShort, useNotice } from "./TeacherUi";

function statusOf(h: HomeworkOverviewItem, now: number) {
  if (h.submission?.status === "SUBMITTED") return <Tag tone="amber">To review</Tag>;
  if (h.submission?.status === "REVIEWED") return <Tag tone="green">Reviewed</Tag>;
  if (h.dueDate && new Date(h.dueDate).getTime() < now) return <Tag tone="red">Overdue</Tag>;

  return <Tag tone="gray">Not submitted</Tag>;
}

const EMPTY_TEXT: Record<HomeworkTabKey, string> = {
  pending: "Nothing pending.",
  submitted: "Nothing waiting for review.",
  reviewed: "Nothing reviewed yet.",
};

/**
 * My classes > Homework: one page grouped by course, then student, split into
 * Pending / Submitted / Reviewed. New homework is assigned from the course's own
 * card, so it lands under that course instead of in a separate list.
 */
export default function HomeworkTab() {
  const { homeworks, loading, error, assign, review } = useHomeworkOverview();
  const { enrollments } = useTeacherEnrollments();
  const [tab, setTab] = useState<HomeworkTabKey>("pending");
  const [assigning, setAssigning] = useState(false);
  const [assignCourseId, setAssignCourseId] = useState<string | undefined>(undefined);
  const [reviewing, setReviewing] = useState<HomeworkOverviewItem | null>(null);
  const notice = useNotice();
  const now = Date.now();

  const counts = useMemo(() => countHomeworkByTab(homeworks), [homeworks]);

  // Every course with an active student gets a card, even before any homework exists.
  const seed = useMemo(() => {
    const courses = new Map<string, string>();

    for (const e of enrollments) {
      if (ACTIVE_ENROLLMENT_STATUSES.has(e.status) && !courses.has(e.course.id)) {
        courses.set(e.course.id, e.course.courseTitle || e.course.subject || "Course");
      }
    }

    return [...courses].map(([courseId, courseTitle]) => ({ courseId, courseTitle }));
  }, [enrollments]);

  const groups = useMemo(() => groupHomework(homeworks, tab, seed), [homeworks, tab, seed]);

  function openAssign(courseId?: string) {
    setAssignCourseId(courseId);
    setAssigning(true);
  }

  return (
    <div>
      <ActionBar
        text="Assign work, then review submissions. No numeric grade."
        action={
          <button type="button" className={PD_BTN_PRI_SM} onClick={() => openAssign()}>
            <Plus size={14} />
            Assign homework
          </button>
        }
      />
      {notice.node}
      {error && <div className="mt-3"><ErrorBanner>{error}</ErrorBanner></div>}

      <HomeworkTabs value={tab} counts={counts} onChange={setTab} />

      {loading ? (
        <div aria-busy="true" aria-label="Loading" className="h-[160px] animate-pulse rounded-2xl bg-[#eeeaf7]" />
      ) : groups.length === 0 ? (
        <div className="overflow-hidden rounded-2xl border border-pd-line bg-white">
          <PdEmpty icon={ClipboardList} title="No homework yet" text="Homework you assign appears here." />
        </div>
      ) : (
        <HomeworkGroupedList
          groups={groups}
          emptyText={EMPTY_TEXT[tab]}
          courseAction={(group) => (
            <button type="button" className={PD_BTN_SEC_SM} onClick={() => openAssign(group.courseId)}>
              <Plus size={14} />
              Assign
            </button>
          )}
          renderItem={(h) => (
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1 basis-[220px]">
                <b className="block truncate text-sm font-semibold text-pd-ink">{h.title}</b>
                <span className="mt-1 flex flex-wrap items-center gap-2">
                  <HomeworkDueBadge dueDate={h.dueDate} submitted={!!h.submission} />
                  {h.submission && (
                    <small className="text-xs text-pd-ink3">
                      Submitted {dShort(h.submission.submittedAt)}
                    </small>
                  )}
                </span>
                {h.submission?.status === "REVIEWED" && h.submission.feedback && (
                  <small className="mt-0.5 block text-xs text-pd-ink2">Feedback: {h.submission.feedback}</small>
                )}
              </div>
              {statusOf(h, now)}
              {h.submission?.status === "SUBMITTED" && (
                <button type="button" className={PD_BTN_SEC_SM} onClick={() => setReviewing(h)}>
                  Review
                </button>
              )}
            </div>
          )}
        />
      )}

      {assigning && (
        <AssignHomeworkDialog
          enrollments={enrollments}
          initialCourseId={assignCourseId}
          onClose={() => setAssigning(false)}
          onAssign={async (input) => {
            const result = await assign(input);
            if (result.ok) {
              setTab("pending");
              notice.show(result.message ?? "Homework assigned");
            }
            return result;
          }}
        />
      )}

      {reviewing && (
        <ReviewHomeworkDialog
          homework={reviewing}
          onClose={() => setReviewing(null)}
          onReview={async (id, feedback) => {
            const result = await review(id, feedback);
            if (result.ok) notice.show("Marked as reviewed");
            return result;
          }}
        />
      )}
    </div>
  );
}
