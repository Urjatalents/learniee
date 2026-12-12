"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { Search, SearchX } from "lucide-react";

import { useUrlSearch } from "@/features/shared/hooks/useUrlSearch";
import { matchesSearch } from "@/lib/search";
import type { ParentCourse } from "@/features/parent/types/course";
import { isGroupType } from "@/features/courses/utils/groupClass";
import { COURSE_GRID } from "@/features/shared/components/courses/CourseCard";
import {
  GridSkeleton,
  PD_SEARCH_INPUT,
  PdEmpty,
  pillFilter,
  teacherDisplayName,
} from "@/features/parent/components/courses/pdUi";

type KindFilter = "all" | "single" | "group";

const KIND_OPTIONS: { key: KindFilter; label: string }[] = [
  { key: "all", label: "All classes" },
  { key: "single", label: "One-on-one" },
  { key: "group", label: "Group classes" },
];

interface Props<T extends ParentCourse> {
  courses: T[];
  loading: boolean;
  error: string;
  renderCourse: (course: T) => ReactNode;
  emptyAction?: ReactNode;
}

/**
 * Course catalogue: approved courses (one-on-one and group together), searchable
 * (also by `?q=` from the top bar) and filterable by class type and subject.
 * `?type=group` opens with the group filter on.
 */
export default function CourseBrowser<T extends ParentCourse>({
  courses: allCourses,
  loading,
  error,
  renderCourse,
  emptyAction,
}: Props<T>) {
  const searchParams = useSearchParams();
  const [kind, setKind] = useState<KindFilter>(searchParams.get("type") === "group" ? "group" : "all");
  const groupOnly = kind === "group";
  const courses = useMemo(
    () =>
      kind === "all"
        ? allCourses
        : allCourses.filter((c) => isGroupType(c.type) === (kind === "group")),
    [allCourses, kind],
  );

  const [subject, setSubject] = useState("All");

  // Shared with the top-bar box through `?q=`. A search typed up there clears
  // the pills so they can't hide its matches.
  const [query, setQuery] = useUrlSearch(true, () => {
    setKind("all");
    setSubject("All");
  });

  const subjects = useMemo(
    () => [
      "All",
      ...[...new Set(courses.map((c) => c.subject).filter((s): s is string => !!s))].sort(),
    ],
    [courses],
  );
  const activeSubject = subjects.includes(subject) ? subject : "All";

  const list = useMemo(() => {
    return courses.filter((c) => {
      if (activeSubject !== "All" && c.subject !== activeSubject) return false;
      return matchesSearch(query, c.courseTitle, c.subject, c.grade, c.board, teacherDisplayName(c.teacher));
    });
  }, [courses, query, activeSubject]);

  return (
    <div>
      <div className="relative mt-5 mb-3">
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

      {error && (
        <p className="mb-4 rounded-xl bg-pd-red-bg px-4 py-3 text-sm font-semibold text-pd-red">
          {error}
        </p>
      )}

      {loading ? (
        <GridSkeleton />
      ) : list.length === 0 ? (
        <PdEmpty
          icon={SearchX}
          title={
            courses.length === 0
              ? groupOnly
                ? "No group classes yet"
                : "No courses yet"
              : "No courses match"
          }
          text={
            courses.length === 0
              ? groupOnly
                ? "Group classes appear here once teachers publish them and our team approves them."
                : "Courses appear here once teachers publish them and our team approves them. You can also request a custom class."
              : "Try another class type, subject or search term."
          }
          action={emptyAction}
        />
      ) : (
        <div className={COURSE_GRID}>
          {list.map((c) => renderCourse(c))}
        </div>
      )}

    </div>
  );
}
