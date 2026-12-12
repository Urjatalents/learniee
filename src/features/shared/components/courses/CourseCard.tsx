import type { CSSProperties, ReactNode } from "react";
import Link from "next/link";

import CourseCardMedia from "@/features/shared/components/CourseCardMedia";
import { NeutralAvatar, RatingBadge, Tag } from "@/features/parent/components/home/HomeBits";
import { SUBJECT_COLOR } from "@/features/parent/components/home/homeLogic";
import {
  groupBookingFromCourse,
  groupJoinLabel,
  groupLabel,
  groupModeLabel,
  isGroupType,
} from "@/features/courses/utils/groupClass";
import { formatSchedule } from "@/features/shared/utils/weekdays";

/** Every course grid uses this, so cards are the same size on every page. */
export const COURSE_GRID = "grid auto-rows-fr grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3";

export interface CourseCardData {
  id: string;
  courseTitle?: string | null;
  subject?: string | null;
  grade?: string | null;
  board?: string | null;
  type?: string | null;
  duration?: string | null;
  language?: string | null;
  frequency?: string | null;
  modules?: string | null;
  price?: string | number | null;
  thumbnailUrl?: string | null;
  introVideoUrl?: string | null;
  teacher?: {
    firstName: string;
    lastName: string;
    visibleName: string | null;
    photoUrl?: string | null;
    averageRating: number | null;
  } | null;
  groupMaxStudents?: number | null;
  groupDays?: number[] | null;
  groupTime?: string | null;
  groupMode?: string | null;
  groupJoinMode?: string | null;
  groupStartDate?: string | null;
  groupEndDate?: string | null;
  groupKind?: string | null;
  groupRecurrence?: string | null;
  groupAgeMin?: number | null;
  groupAgeMax?: number | null;
  groupRegStartDate?: string | null;
  groupRegEndDate?: string | null;
  groupSeatsTaken?: number;
}

interface Props {
  course: CourseCardData;
  /** Makes the whole card open this page. */
  href?: string;
  /** Extra chip under the rating (e.g. "Approved", "Your course"). */
  badge?: ReactNode;
  /** Extra detail rows for one page (e.g. "Created"). */
  extraRows?: [string, ReactNode][];
  /** Right side of the price row. */
  action?: ReactNode;
}

function gradeText(grade: string | null | undefined) {
  return (grade ?? "").trim();
}

function groupRows(course: CourseCardData): [string, ReactNode][] {
  if (!isGroupType(course.type)) return [];

  const booking = groupBookingFromCourse(course);
  const rows: [string, ReactNode][] = [];

  if (course.groupDays?.length) rows.push(["Schedule", formatSchedule(course.groupDays, course.groupTime)]);
  if (course.groupMode) rows.push(["Runs", groupModeLabel(course)]);

  const joining = groupJoinLabel(course);
  if (joining) rows.push(["Joining", joining]);

  if (course.groupAgeMin != null && course.groupAgeMax != null) {
    rows.push(["Ages", `${course.groupAgeMin}–${course.groupAgeMax}`]);
  }

  // Seat counts are only sent by the catalogue APIs.
  if (course.groupSeatsTaken != null && course.groupMaxStudents) {
    rows.push(["Seats", `${course.groupSeatsTaken} of ${course.groupMaxStudents} taken`]);
  }

  if (booking?.regStartDate) {
    rows.push(["Registration", `${booking.regStartDate} to ${booking.lastRegistrationDate ?? "open"}`]);
  }

  return rows;
}

/**
 * The one course card for Parents and Teachers: 16:9 media, title, teacher,
 * every course detail, then price and the page's own action.
 */
export default function CourseCard({ course, href, badge, extraRows = [], action }: Props) {
  const subject = course.subject || "Course";
  const title = course.courseTitle || "Untitled course";
  const teacher = course.teacher;
  const teacherName = teacher
    ? teacher.visibleName || `${teacher.firstName} ${teacher.lastName}`.trim() || "Teacher"
    : "";
  const rating = teacher?.averageRating;
  const price = Number(course.price);
  const group = isGroupType(course.type);

  const rows: [string, ReactNode][] = [
    ["Grade", gradeText(course.grade)],
    ["Board", course.board],
    ["Class type", group ? groupLabel(course.groupMaxStudents) : course.type],
    ["Duration", course.duration],
    ["Language", course.language],
    ["Frequency", course.frequency],
    ["Modules", course.modules],
    ...groupRows(course),
    ...extraRows,
  ];

  const media = (
    <CourseCardMedia
      thumbnailUrl={course.thumbnailUrl}
      videoUrl={course.introVideoUrl}
      alt={title}
      className="shrink-0 bg-(--sc)"
      fallback={
        <span
          aria-hidden="true"
          className="absolute -bottom-[26px] right-3.5 text-[92px] font-bold leading-none text-white/20"
        >
          {subject[0]}
        </span>
      }
    >
      <div className="flex h-full items-start justify-between gap-2 p-3.5">
        <Tag tone="violet" className="relative bg-white/90! text-(--sc)!">
          {subject}
        </Tag>
        <div className="flex flex-col items-end gap-1.5">
          <RatingBadge rating={rating != null ? Number(rating.toFixed(1)) : null} />
          {badge}
        </div>
      </div>
    </CourseCardMedia>
  );

  return (
    <article
      style={{ "--sc": SUBJECT_COLOR[subject] ?? "#5931a2" } as CSSProperties}
      className="flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-pd-line bg-white transition-colors hover:border-pd-line2"
    >
      {href ? (
        <Link href={href} aria-label={title} className="block shrink-0">
          {media}
        </Link>
      ) : (
        media
      )}

      <div className="relative flex flex-1 flex-col gap-3 px-[18px] pb-[18px] pt-4">
        <h3 className="min-h-[42px] break-words font-heading text-[15px] font-semibold leading-[1.4] text-pd-ink">
          {href ? (
            <Link href={href} className="after:absolute after:inset-0 after:z-0 hover:text-pd-brand-d">
              {title}
            </Link>
          ) : (
            title
          )}
        </h3>

        {teacher && (
          <div className="flex min-w-0 items-center gap-2 text-[13px] font-bold text-pd-ink2">
            <NeutralAvatar name={teacherName} small photoUrl={teacher.photoUrl} />
            <span className="truncate">{teacherName}</span>
          </div>
        )}

        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-pd-ink3">{label}</dt>
              <dd className="min-w-0 break-words text-pd-ink2">{value || "—"}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          <span className="text-lg font-semibold text-pd-ink">
            {Number.isFinite(price) && price > 0 ? `₹${Math.round(price).toLocaleString("en-IN")}` : "—"}
            <small className="text-xs font-bold text-pd-ink3">/session</small>
          </span>
          {action && <div className="relative z-10">{action}</div>}
        </div>
      </div>
    </article>
  );
}
