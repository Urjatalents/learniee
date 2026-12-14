"use client";

import { useMemo, useState } from "react";
import { Search, SearchX } from "lucide-react";

import TeacherCourseCard, {
  TEACHER_COURSE_GRID,
} from "@/features/teacher/components/courses/TeacherCourseCard";
import {
  GridSkeleton,
  PD_SEARCH_INPUT,
  PdEmpty,
  pillFilter,
} from "@/features/parent/components/courses/pdUi";
import { useTeacherAllCourses } from "@/features/courses/hooks/useTeacherAllCourses";
import { isGroupType } from "@/features/courses/utils/groupClass";
import PdErrorState from "@/features/shared/components/PdErrorState";
import { usePagedList } from "@/features/shared/hooks/usePagedList";
import ShowMoreButton from "@/features/shared/components/ShowMoreButton";
import { matchesSearch } from "@/lib/search";

type KindFilter = "all" | "single" | "group";

const KIND_OPTIONS: { key: KindFilter; label: string }[] = [
  { key: "all", label: "All classes" },
  { key: "single", label: "One-on-one" },
  { key: "group", label: "Group classes" },
];

/**
 * "All courses" tab of /teacher/courses: every approved course on the platform,
 * the same list a Parent sees on Find a course, with search and filters. Read-only.
 */
export default function AllCoursesView() {
  const { courses: allCourses, loading, error, reload } = useTeacherAllCourses();
  const [kind, setKind] = useState<KindFilter>("all");
  const [subject, setSubject] = useState("All");
  const [query, setQuery] = useState("");

  const courses = useMemo(
    () =>
      kind === "all"
        ? allCourses
        : allCourses.filter((c) => isGroupType(c.type) === (kind === "group")),
    [allCourses, kind],
  );

  const subjects = useMemo(
    () => [
      "All",
      ...[...new Set(courses.map((c) => c.subject).filter((s): s is string => !!s))].sort(),
    ],
    [courses],
  );
  const activeSubject = subjects.includes(subject) ? subject : "All";

  const list = useMemo(
    () =>
      courses.filter((c) => {
        if (activeSubject !== "All" && c.subject !== activeSubject) return false;
        const t = c.teacher;
        return matchesSearch(
          query,
          c.courseTitle,
          c.subject,
          c.grade,
          c.board,
          t ? t.visibleName || `${t.firstName} ${t.lastName}` : null,
        );
      }),
    [courses, query, activeSubject],
  );

  const paged = usePagedList(list, 12, `${kind}|${activeSubject}|${query}`);

  if (error && allCourses.length === 0 && !loading) {
    return (
      <div className="mt-6">
        <PdErrorState message={error} onRetry={reload} />
      </div>
    );
  }

  return (
    <div>
      <div className="relative mb-3 mt-5">
        <Search
          size={18}
          aria-hidden="true"
          className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-pd-ink3"
        />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search courses or teachers"
          aria-label="Search courses"
          className={PD_SEARCH_INPUT}
        />
      </div>

      <div role="group" aria-label="Class type" className="mb-3 flex flex-wrap gap-2">
        {KIND_OPTIONS.map((o) => (
          <button
            key={o.key}
            type="button"
            aria-pressed={kind === o.key}
            onClick={() => setKind(o.key)}
            className={pillFilter(kind === o.key)}
          >
            {o.label}
          </button>
        ))}
      </div>

      {subjects.length > 1 && (
        <div role="group" aria-label="Subject" className="mb-4 flex flex-wrap gap-2">
          {subjects.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={activeSubject === s}
              onClick={() => setSubject(s)}
              className={pillFilter(activeSubject === s)}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <GridSkeleton />
      ) : list.length === 0 ? (
        <PdEmpty
          icon={SearchX}
          title={courses.length === 0 ? "No courses yet" : "No courses match"}
          text={
            courses.length === 0
              ? "Approved courses from all teachers appear here."
              : "Try another class type, subject or search term."
          }
        />
      ) : (
        <>
          <div className={TEACHER_COURSE_GRID}>
            {paged.visible.map((c) => (
              <TeacherCourseCard key={c.id} course={c} />
            ))}
          </div>
          <ShowMoreButton remaining={paged.remaining} onClick={paged.showMore} />
        </>
      )}
    </div>
  );
}
