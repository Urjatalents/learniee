"use client";

import Link from "next/link";

import { useApprovedCourses } from "@/features/parent/hooks/useApprovedCourses";
import type { ParentCourse } from "@/features/parent/types/course";
import { groupBookingFromCourse, groupRegistrationState, isGroupType } from "@/features/courses/utils/groupClass";
import CourseBrowser from "@/features/shared/components/courses/CourseBrowser";
import CourseCard from "@/features/shared/components/courses/CourseCard";
import { PD_BTN_PRI_SM, PD_BTN_SEC } from "@/features/parent/components/courses/pdUi";

/** Enroll button: disabled when a group is full or outside its registration period. */
function EnrollAction({ course }: { course: ParentCourse }) {
  const booking = isGroupType(course.type) ? groupBookingFromCourse(course) : null;
  // Free seats owed to waiting children don't count for a newcomer.
  const full =
    !!booking && booking.maxStudents !== null && booking.seatsTaken + booking.waiting >= booking.maxStudents;
  const canWait = full && booking.waiting < booking.waitlistMax;
  const registration = booking ? groupRegistrationState(booking.regStartDate, booking.lastRegistrationDate) : "OPEN";

  if (canWait && registration === "OPEN") {
    return (
      <Link href={`/parent/courses/${course.id}?mode=enroll`} className={PD_BTN_PRI_SM}>
        Join waitlist
      </Link>
    );
  }

  if (full || registration !== "OPEN") {
    return (
      <button type="button" disabled className={`${PD_BTN_PRI_SM} disabled:cursor-not-allowed disabled:opacity-40`}>
        {full ? "Full" : registration === "NOT_OPEN" ? "Not open yet" : "Closed"}
      </button>
    );
  }

  // Straight to the course page's enroll tab; the child is picked there.
  return (
    <Link href={`/parent/courses/${course.id}?mode=enroll`} className={PD_BTN_PRI_SM}>
      Enroll
    </Link>
  );
}

/** "Courses" tab of Find a course. */
export default function CoursesView() {
  const { courses, loading, error } = useApprovedCourses();

  return (
    <CourseBrowser
      courses={courses}
      loading={loading}
      error={error}
      emptyAction={
        <Link href="/parent/courses?tab=request" className={PD_BTN_SEC}>
          Request a class
        </Link>
      }
      renderCourse={(course) => (
        <CourseCard
          key={course.id}
          course={course}
          href={`/parent/courses/${course.id}`}
          action={<EnrollAction course={course} />}
        />
      )}
    />
  );
}
