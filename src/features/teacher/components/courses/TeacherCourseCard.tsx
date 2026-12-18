import { useState, type CSSProperties } from "react";
import { Trash2 } from "lucide-react";

import type { Course } from "@/features/courses/hooks/useTeacherCourses";
import { NeutralAvatar, RatingBadge, Tag } from "@/features/parent/components/home/HomeBits";
import { SUBJECT_COLOR } from "@/features/parent/components/home/homeLogic";
import { coursePrice, rupees } from "@/features/parent/components/courses/pdUi";
import CourseCardMedia from "@/features/shared/components/CourseCardMedia";
import {
  groupBookingFromCourse,
  groupLabel,
  groupRegistrationState,
  isGroupType,
} from "@/features/courses/utils/groupClass";

/** Grid every Teacher course list uses; identical to the Parent course list's. */
export const TEACHER_COURSE_GRID = "grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3";

/**
 * The one course card on the Teacher side (My courses, All courses, Home).
 * Same look, size and details as the card on the Parent "Find a course" page:
 * image / hover video, subject, rating, title, teacher, group tags, price.
 * Not a link and no Enroll button; the only addition is an Approved / Under
 * review tag on the teacher's own courses.
 */
export default function TeacherCourseCard({
  course,
  compact = false,
  onDelete,
}: {
  course: Course;
  /** Home-page look: same as the Parent "Courses for your children" cards. */
  compact?: boolean;
  /** When given, a delete button (with a confirm step) shows bottom right. */
  onDelete?: (courseId: string) => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [blockedNote, setBlockedNote] = useState(false);
  const deleteBlocked = (course.liveEnrollments ?? 0) > 0;

  async function handleDelete() {
    if (!onDelete) return;
    try {
      setDeleting(true);
      setDeleteError("");
      await onDelete(course.id);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Failed to delete course.");
      setDeleting(false);
    }
  }
  const subject = course.subject ?? "Course";
  const teacher = course.teacher;
  const name = teacher
    ? teacher.visibleName || `${teacher.firstName} ${teacher.lastName}`.trim() || "Teacher"
    : "Teacher";
  const price = coursePrice(course.price);
  const rating = teacher?.averageRating ?? null;
  const group = isGroupType(course.type);
  const booking = group ? groupBookingFromCourse(course) : null;
  const full = !!booking && booking.maxStudents !== null && booking.seatsTaken >= booking.maxStudents;
  const registration = booking
    ? groupRegistrationState(booking.regStartDate, booking.lastRegistrationDate)
    : "OPEN";
  const unavailable = full || registration !== "OPEN";
  const unavailableLabel = full
    ? "Full"
    : registration === "NOT_OPEN"
      ? `Opens ${booking?.regStartDate ?? ""}`
      : "Registration closed";
  const approved = course.status === "APPROVED";

  return (
    <article
      style={{ "--sc": SUBJECT_COLOR[subject] ?? "#5931a2" } as CSSProperties}
      className={`flex min-w-0 flex-col overflow-hidden border border-pd-line bg-white transition-colors hover:border-pd-line2 ${compact ? "rounded-xl" : "rounded-2xl"}`}
    >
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

      <div className="relative flex flex-1 flex-col gap-3 px-[18px] pb-[18px] pt-4">
        <h3 className={`font-heading text-[15px] font-semibold leading-[1.4] ${compact ? "line-clamp-2" : ""}`}>
          {course.courseTitle || "Untitled course"}
        </h3>

        <div className="flex min-w-0 items-center gap-2 text-[13px] font-bold text-pd-ink2">
          <NeutralAvatar name={name} small photoUrl={teacher?.photoUrl} />
          <span className="truncate">{name}</span>
        </div>

        {(group || course.isOwn) && (
          <div className="flex flex-wrap gap-1.5">
            {group && <Tag tone="amber">{groupLabel(course.groupMaxStudents)}</Tag>}
            {booking?.ageMin != null && booking.ageMax != null && (
              <Tag tone="violet">{`Ages ${booking.ageMin}–${booking.ageMax}`}</Tag>
            )}
            {group && unavailable && <Tag tone="amber">{unavailableLabel}</Tag>}
            {course.isOwn && (
              <Tag tone={approved ? "green" : "amber"}>{approved ? "Approved" : "Under review"}</Tag>
            )}
          </div>
        )}

        <div className="mt-auto flex items-center justify-between gap-2">
          <span className="text-lg font-semibold">
            {price ? rupees(price) : "—"}
            <small className="text-xs font-bold text-pd-ink3">/session</small>
          </span>
        </div>

        {onDelete && (
          <div className="flex flex-col items-end gap-1.5">
            {deleteError && <p className="text-xs font-semibold text-red-600">{deleteError}</p>}
            {confirming ? (
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-pd-ink2">Delete this course?</span>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => {
                    setConfirming(false);
                    setDeleteError("");
                  }}
                  className="rounded-lg px-2 py-1 text-xs font-semibold text-pd-ink2 hover:bg-pd-b50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={handleDelete}
                  className="rounded-lg bg-red-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
                >
                  {deleting ? "Deleting…" : "Yes, delete"}
                </button>
              </div>
            ) : deleteBlocked ? (
              <>
                {blockedNote && (
                  <p role="status" className="text-right text-xs font-semibold text-pd-ink2">
                    This course cannot be deleted now as an enrollment is ongoing. Please contact admin.
                  </p>
                )}
                <button
                  type="button"
                  aria-disabled="true"
                  onClick={() => setBlockedNote(true)}
                  aria-label={`Delete ${course.courseTitle || "course"} (not available, enrollment ongoing)`}
                  className="inline-flex cursor-not-allowed items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-gray-400 opacity-70"
                >
                  <Trash2 size={14} />
                  Delete
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => setConfirming(true)}
                aria-label={`Delete ${course.courseTitle || "course"}`}
                className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50"
              >
                <Trash2 size={14} />
                Delete
              </button>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
