"use client";

import { useState } from "react";
import { ClipboardList, Plus } from "lucide-react";

import ErrorBanner from "@/features/shared/components/ErrorBanner";
import {
  FilterSelect,
  GroupBySelect,
  groupItems,
  Pills,
  uniqueOptions,
  type GroupBy,
} from "@/features/shared/components/ListControls";
import { homeworkState, HomeworkStateTag } from "@/features/shared/components/homework/homeworkState";
import { PD_BTN_PRI_SM, PD_BTN_SEC_SM, PdEmpty } from "@/features/parent/components/courses/pdUi";
import { useTeacherEnrollments } from "@/features/teacher/hooks/useEnrollments";
import {
  useHomeworkOverview,
  type HomeworkOverviewItem,
} from "@/features/teacher/hooks/useHomeworkOverview";
import AssignHomeworkDialog from "./AssignHomeworkDialog";
import ReviewHomeworkDialog from "./ReviewHomeworkDialog";
import { ActionBar, TD_CARD, TD_ROW, dShort, useNotice } from "./TeacherUi";

const STATE_FILTERS = [
  { value: "", label: "All" },
  { value: "SUBMITTED", label: "To review" },
  { value: "PENDING", label: "Not submitted" },
  { value: "OVERDUE", label: "Overdue" },
  { value: "REVIEWED", label: "Reviewed" },
];

const courseName = (h: HomeworkOverviewItem) => h.subject ?? h.courseTitle ?? "Course";

/** One assignment given to several students shares this key. */
const assignmentKey = (h: HomeworkOverviewItem) =>
  h.groupShareId ?? `${h.courseId}|${h.title}|${h.dueDate ?? ""}|${h.createdAt.slice(0, 10)}`;

/** My classes > Homework: one list, grouped by student or course. */
export default function HomeworkTab() {
  const { homeworks, loading, error, assign, review } = useHomeworkOverview();
  const { enrollments } = useTeacherEnrollments();
  const [assigning, setAssigning] = useState(false);
  const [reviewing, setReviewing] = useState<HomeworkOverviewItem | null>(null);
  const notice = useNotice();
  const [now] = useState(() => Date.now());
  const [groupBy, setGroupBy] = useState<GroupBy>("course");
  const [status, setStatus] = useState("");
  const [student, setStudent] = useState("");
  const [course, setCourse] = useState("");

  const stateOf = (h: HomeworkOverviewItem) => homeworkState(h.submission?.status, h.dueDate, now);
  const shown = homeworks.filter(
    (h) =>
      (!student || h.studentId === student) &&
      (!course || h.courseId === course) &&
      (!status || stateOf(h) === status),
  );
  const groups = groupItems(shown, (h) => (groupBy === "student" ? h.studentId : h.courseId));

  /** Status and Review button for one student's copy. */
  const actions = (h: HomeworkOverviewItem) => (
    <>
      <HomeworkStateTag state={stateOf(h)} submittedLabel="To review" />
      {h.submission?.status === "SUBMITTED" && (
        <button type="button" className={PD_BTN_SEC_SM} onClick={() => setReviewing(h)}>
          Review
        </button>
      )}
    </>
  );

  const studentRow = (h: HomeworkOverviewItem) => (
    <div key={h.id} className={TD_ROW}>
      <div className="min-w-0 flex-1 basis-[220px]">
        <b className="block truncate text-sm font-semibold text-pd-ink">{h.title}</b>
        <small className="block truncate text-xs text-pd-ink3">
          {courseName(h)}
          {h.dueDate ? ` · Due ${dShort(h.dueDate)}` : ""}
        </small>
      </div>
      {actions(h)}
    </div>
  );

  /** By course: one entry per assignment, with its students underneath. */
  const assignmentRows = (items: HomeworkOverviewItem[]) =>
    groupItems(items, assignmentKey).map((a) => {
      const first = a.items[0];
      const toReview = a.items.filter((h) => h.submission?.status === "SUBMITTED").length;

      return (
        <details key={a.key} className="border-t border-pd-line first:border-t-0">
          <summary className="cursor-pointer px-[18px] py-3">
            <b className="text-sm font-semibold text-pd-ink">{first.title}</b>
            <small className="ml-2 text-xs text-pd-ink3">
              {a.items.length} student{a.items.length === 1 ? "" : "s"}
              {first.dueDate ? ` · Due ${dShort(first.dueDate)}` : ""}
              {toReview > 0 ? ` · ${toReview} to review` : ""}
            </small>
          </summary>
          {a.items.map((h) => (
            <div key={h.id} className={`${TD_ROW} bg-pd-b50/40 first:border-t`}>
              <span className="min-w-0 flex-1 truncate text-sm text-pd-ink2">{h.studentName}</span>
              {actions(h)}
            </div>
          ))}
        </details>
      );
    });

  return (
    <div>
      <ActionBar
        text="Assign work, then review submissions. No numeric grade."
        action={
          <button type="button" className={PD_BTN_PRI_SM} onClick={() => setAssigning(true)}>
            <Plus size={14} />
            Assign homework
          </button>
        }
      />
      {notice.node}
      {error && <div className="mt-3"><ErrorBanner>{error}</ErrorBanner></div>}

      <div className="mb-3 mt-4 flex flex-wrap gap-2">
        <GroupBySelect value={groupBy} onChange={setGroupBy} />
        <FilterSelect
          label="Course"
          allLabel="All courses"
          value={course}
          onChange={setCourse}
          options={uniqueOptions(homeworks, (h) => h.courseId, courseName)}
        />
        <FilterSelect
          label="Student"
          allLabel="All students"
          value={student}
          onChange={setStudent}
          options={uniqueOptions(homeworks, (h) => h.studentId, (h) => h.studentName)}
        />
      </div>
      <Pills options={STATE_FILTERS} value={status} onChange={setStatus} />

      {loading ? (
        <div className={`${TD_CARD} mt-3`}>
          <div aria-busy="true" aria-label="Loading" className="h-[160px] animate-pulse bg-[#eeeaf7]" />
        </div>
      ) : shown.length === 0 ? (
        <div className={`${TD_CARD} mt-3`}>
          <PdEmpty
            icon={ClipboardList}
            title="No homework"
            text={homeworks.length === 0 ? "Homework you assign appears here." : "Nothing matches these filters."}
          />
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.key} className="mt-5">
            <h2 className="mb-2 font-heading text-[17px] font-semibold text-pd-ink">
              {groupBy === "student" ? g.items[0].studentName : courseName(g.items[0])}
            </h2>
            <div className={TD_CARD}>
              {groupBy === "student" ? g.items.map(studentRow) : assignmentRows(g.items)}
            </div>
          </section>
        ))
      )}

      {assigning && (
        <AssignHomeworkDialog
          enrollments={enrollments}
          onClose={() => setAssigning(false)}
          onAssign={async (input) => {
            const result = await assign(input);
            if (result.ok) notice.show(result.message ?? "Homework assigned");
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
