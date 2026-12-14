"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Search, SearchX } from "lucide-react";

import { useApprovedCourses } from "@/features/parent/hooks/useApprovedCourses";
import { useUrlSearch } from "@/features/shared/hooks/useUrlSearch";
import { usePagedList } from "@/features/shared/hooks/usePagedList";
import ShowMoreButton from "@/features/shared/components/ShowMoreButton";
import { matchesSearch } from "@/lib/search";
import type { ParentCourse } from "@/features/parent/types/course";
import { NeutralAvatar, RatingBadge, Tag } from "@/features/parent/components/home/HomeBits";
import { SUBJECT_COLOR } from "@/features/parent/components/home/homeLogic";
import {
  groupBookingFromCourse,
  groupLabel,
  groupRegistrationState,
  groupSeatState,
  isGroupType,
} from "@/features/courses/utils/groupClass";
import CourseCardMedia from "@/features/shared/components/CourseCardMedia";
import {
  GridSkeleton,
  PD_BTN_PRI_SM,
  PD_BTN_SEC,
  PD_SEARCH_INPUT,
  PdEmpty,
  coursePrice,
  pillFilter,
  rupees,
  teacherDisplayName,
} from "@/features/parent/components/courses/pdUi";

function CourseCard({ course }: { course: ParentCourse }) {
  const subject = course.subject ?? "Course";
  const name = teacherDisplayName(course.teacher);
  const price = coursePrice(course.price);
  const rating = course.teacher.averageRating;
  const group = isGroupType(course.type);
  const booking = group ? groupBookingFromCourse(course) : null;
  const registration = booking ? groupRegistrationState(booking.regStartDate, booking.lastRegistrationDate) : "OPEN";
  // A seat held for one of this parent's children is theirs to take, so it never reads as full.
  const seatState = booking
    ? groupSeatState({
        maxStudents: booking.maxStudents,
        seatsTaken: booking.seatsTaken,
        offeredSeats: booking.offeredSeats,
        waitlistLimit: booking.waitlistLimit,
        waitlistCount: booking.waitlistCount,
      })
    : "OPEN_SEATS";
  const hasMyOffer = !!course.groupHasMyOffer;
  // Full: "Join waitlist" while the waitlist has room, "Full" once it does not.
  const waitlistOpen = seatState === "WAITLIST" && !hasMyOffer && registration === "OPEN";
  const full = seatState === "FULL" && !hasMyOffer;
  // A group can't be joined when it is full or outside its registration period.
  const unavailable = full || registration !== "OPEN";
  const unavailableLabel = full
    ? "Full"
    : registration === "NOT_OPEN"
      ? `Opens ${booking?.regStartDate ?? ""}`
      : "Registration closed";

  return (
    <article
      style={{ "--sc": SUBJECT_COLOR[subject] ?? "#5931a2" } as React.CSSProperties}
      className="flex min-w-0 flex-col overflow-hidden rounded-2xl border border-pd-line bg-white transition-colors hover:border-pd-line2"
    >
      <Link href={`/parent/courses/${course.id}`} aria-label={course.courseTitle || subject} className="block">
      <CourseCardMedia
        thumbnailUrl={course.thumbnailUrl}
        videoUrl={course.introVideoUrl}
        alt={course.courseTitle || subject}
        className="bg-(--sc)"
        fallback={
          <span className="absolute -bottom-[26px] right-3.5 text-[92px] font-bold leading-none text-white/20">
            {subject[0]}
          </span>
        }
      >
        <div className="flex h-full items-start justify-between p-3.5">
          <Tag tone="violet" className="relative bg-white/90! text-(--sc)!">
            {subject}
          </Tag>
          <RatingBadge rating={rating != null ? Number(rating.toFixed(1)) : null} />
        </div>
      </CourseCardMedia>
      </Link>

      <div className="relative flex flex-1 flex-col gap-3 px-[18px] pb-[18px] pt-4">
        <h3 className="font-heading text-[15px] font-semibold leading-[1.4]">
          <Link
            href={`/parent/courses/${course.id}`}
            className="after:absolute after:inset-0 after:z-0 hover:text-pd-brand-d"
          >
            {course.courseTitle || "Untitled course"}
          </Link>
        </h3>

        <div className="flex min-w-0 items-center gap-2 text-[13px] font-bold text-pd-ink2">
          <NeutralAvatar name={name} small photoUrl={course.teacher.photoUrl} />
          <span className="truncate">{name}</span>
        </div>

        {group && (
          <div className="flex flex-wrap gap-1.5">
            <Tag tone="amber">{groupLabel(course.groupMaxStudents)}</Tag>
            {booking?.ageMin != null && booking.ageMax != null && (
              <Tag tone="violet">{`Ages ${booking.ageMin}–${booking.ageMax}`}</Tag>
            )}
            {unavailable && <Tag tone="amber">{unavailableLabel}</Tag>}
            {!unavailable && waitlistOpen && <Tag tone="amber">Full · waitlist open</Tag>}
            {!unavailable && hasMyOffer && <Tag tone="violet">Seat held for you</Tag>}
          </div>
        )}

        <div className="mt-auto flex items-center justify-between gap-2">
          <span className="text-lg font-semibold">
            {price ? rupees(price) : "—"}
            <small className="text-xs font-bold text-pd-ink3">/session</small>
          </span>
          {unavailable ? (
            <button
              type="button"
              disabled
              className={`${PD_BTN_PRI_SM} disabled:cursor-not-allowed disabled:opacity-40`}
            >
              {full ? "Full" : "Enroll"}
            </button>
          ) : (
            // Straight to the course page's enroll tab; the child is picked there.
            <Link
              href={`/parent/courses/${course.id}?mode=enroll`}
              className={`${PD_BTN_PRI_SM} relative z-10`}
            >
              {waitlistOpen ? "Join waitlist" : "Enroll"}
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

type KindFilter = "all" | "single" | "group";

const KIND_OPTIONS: { key: KindFilter; label: string }[] = [
  { key: "all", label: "All classes" },
  { key: "single", label: "One-on-one" },
  { key: "group", label: "Group classes" },
];

/**
 * "Courses" tab — approved courses (one-on-one and group together), searchable
 * (also by `?q=` from the top bar) and filterable by class type and subject.
 * `?type=group` opens with the group filter on.
 */
export default function CoursesView() {
  const { courses: allCourses, loading, error } = useApprovedCourses();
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

  // Page by page: cards (and their images / hover videos) below the fold are
  // only created after "Show more".
  const paged = usePagedList(list, 12, `${kind}|${activeSubject}|${query}`);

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
              : "Try another class type, subject or search term, or request a custom class."
          }
          action={
            <Link href="/parent/courses?tab=request" className={PD_BTN_SEC}>
              Request a class
            </Link>
          }
        />
      ) : (
        <>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3">
            {paged.visible.map((c) => (
              <CourseCard key={c.id} course={c} />
            ))}
          </div>
          <ShowMoreButton remaining={paged.remaining} onClick={paged.showMore} />
        </>
      )}

    </div>
  );
}
