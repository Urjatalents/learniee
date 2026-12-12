"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight, ClipboardList } from "lucide-react";

import { useParentHomeworkOverview, type ParentHomeworkRow } from "@/features/parent/hooks/useHomeworkOverview";
import { GridSkeleton, PdEmpty } from "@/features/parent/components/courses/pdUi";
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

const STATE_FILTERS = [
  { value: "", label: "All" },
  { value: "PENDING", label: "To do" },
  { value: "OVERDUE", label: "Overdue" },
  { value: "SUBMITTED", label: "Submitted" },
  { value: "REVIEWED", label: "Reviewed" },
];

const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

/** My Classes > Homework tab: every child's homework in one grouped list. */
export default function HomeworkTestsView() {
  const { homeworks, loading, error } = useParentHomeworkOverview();
  const [groupBy, setGroupBy] = useState<GroupBy>("student");
  const [status, setStatus] = useState("");
  const [student, setStudent] = useState("");
  const [course, setCourse] = useState("");
  const [now] = useState(() => Date.now());

  const shown = homeworks.filter(
    (h) =>
      (!student || h.studentId === student) &&
      (!course || h.courseId === course) &&
      (!status || homeworkState(h.submissionStatus, h.dueDate, now) === status),
  );
  const groups = groupItems(shown, (h) => (groupBy === "student" ? h.studentId : h.courseId));

  const row = (h: ParentHomeworkRow) => {
    // Only running classes have a homework page to open.
    const open = h.enrollmentStatus === "ACTIVE" || h.enrollmentStatus === "LAPSED";
    const body = (
      <>
        <div className="min-w-0 flex-1">
          <b className="block truncate text-sm font-medium">{h.title}</b>
          <small className="block truncate text-[13px] text-pd-ink3">
            {groupBy === "student" ? h.courseName : h.studentName}
            {h.dueDate ? ` · Due ${day(h.dueDate)}` : ""}
          </small>
        </div>
        <HomeworkStateTag state={homeworkState(h.submissionStatus, h.dueDate, now)} submittedLabel="Submitted" />
        {open && <ChevronRight size={18} className="text-pd-ink3" />}
      </>
    );
    const cls = "flex w-full items-center gap-3 border-t border-pd-line px-5 py-3.5 first:border-t-0";

    return open ? (
      <Link key={h.id} href={`/parent/enrollments/${h.enrollmentId}/homework`} className={`${cls} hover:bg-pd-b50`}>
        {body}
      </Link>
    ) : (
      <div key={h.id} className={cls}>
        {body}
      </div>
    );
  };

  return (
    <div className="mt-[22px] max-w-[820px]">
      <div className="mb-3 flex flex-wrap gap-2">
        <GroupBySelect value={groupBy} onChange={setGroupBy} />
        <FilterSelect
          label="Student"
          allLabel="All students"
          value={student}
          onChange={setStudent}
          options={uniqueOptions(homeworks, (h) => h.studentId, (h) => h.studentName)}
        />
        <FilterSelect
          label="Course"
          allLabel="All courses"
          value={course}
          onChange={setCourse}
          options={uniqueOptions(homeworks, (h) => h.courseId, (h) => h.courseName)}
        />
      </div>
      <Pills options={STATE_FILTERS} value={status} onChange={setStatus} />

      {error && <ErrorBanner spacing={false}>{error}</ErrorBanner>}

      {loading ? (
        <GridSkeleton count={3} height={64} />
      ) : shown.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-pd-line bg-white">
          <PdEmpty
            icon={ClipboardList}
            title="No homework"
            text={homeworks.length === 0 ? "Homework from teachers appears here." : "Nothing matches these filters."}
          />
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.key} className="mt-5">
            <h2 className="mb-2 font-heading text-[17px] font-semibold text-pd-ink">
              {groupBy === "student" ? g.items[0].studentName : g.items[0].courseName}{" "}
              <span className="text-xs font-medium text-pd-ink3">{g.items.length}</span>
            </h2>
            <div className="overflow-hidden rounded-2xl border border-pd-line bg-white">{g.items.map(row)}</div>
          </section>
        ))
      )}
    </div>
  );
}
