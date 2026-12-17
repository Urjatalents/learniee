"use client";

import { Suspense, useMemo } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Lock } from "lucide-react";

import { GROUP_CLOSED_JOIN_MESSAGE } from "@/features/courses/utils/groupContinue";
import { PD_BTN_PRI } from "@/features/parent/components/courses/pdUi";
import { groupBookingFromCourse } from "@/features/courses/utils/groupClass";
import { useCourseDetail } from "@/features/parent/hooks/useCourseDetail";
import CourseMediaPanel from "@/features/parent/components/course-detail/CourseMediaPanel";
import CourseInfoSection from "@/features/parent/components/course-detail/CourseInfoSection";
import TeacherProfileCard from "@/features/parent/components/course-detail/TeacherProfileCard";
import BookingPanel from "@/features/parent/components/course-detail/BookingPanel";
import TeacherAvailabilityCalendar from "@/features/parent/components/course-detail/TeacherAvailabilityCalendar";
import ReviewsSection from "@/features/parent/components/course-detail/ReviewsSection";
import OtherCoursesByTeacher from "@/features/parent/components/course-detail/OtherCoursesByTeacher";

/**
 * Full course-detail page for a Parent: course media, the
 * teacher's profile (video-forward — see TeacherProfileCard),
 * course details, a date/time booking preview wired to real demo
 * booking, sample reviews, and other courses by the same teacher.
 * Reachable by clicking a course card on /parent.
 *
 * The teacher's intro video is deliberately shown right under the
 * course media, ahead of the course details — teachers and their
 * courses are the platform's core selling point, so "meet the
 * teacher" shouldn't be buried below the fold.
 *
 * Demo booking is wired to the real DemoCoupon backend (see
 * BookingPanel). Reviews (see ReviewsSection, added Sep 17, 2026)
 * are real too — a Parent with an ACTIVE enrollment in this course
 * can leave one review each. Reviews are Month 2 scope per
 * 02-ARCHITECTURE.md's Deliberately Deferred list, built ahead of
 * MVP by explicit request.
 */
export default function CourseDetailPage() {
  const params = useParams<{ courseId: string }>();
  const { course, otherCourses, loading, error } = useCourseDetail(
    params.courseId,
  );
  // Group classes fix their own days, time and price (null for a normal course).
  const group = useMemo(() => (course ? groupBookingFromCourse(course) : null), [course]);

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto p-4 sm:p-8">
        <div className="animate-pulse space-y-5">
          <div className="h-6 w-32 bg-violet-100 rounded-full" />
          <div className="aspect-video w-full bg-violet-100 rounded-3xl" />
          <div className="h-24 bg-violet-50 rounded-3xl" />
        </div>
      </div>
    );
  }

  if (!course) {
    return (
      <div className="max-w-3xl mx-auto p-4 sm:p-8">
        <p className="text-red-600 mb-4">
          {error || "This course couldn't be found."}
        </p>
        <Link href="/parent" className="text-brand underline text-sm">
          Back to dashboard
        </Link>
      </div>
    );
  }

  const teacherName =
    course.teacher.visibleName ||
    `${course.teacher.firstName} ${course.teacher.lastName}`.trim() ||
    "this teacher";

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-8">
      <Link
        href="/parent"
        className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 mb-5"
      >
        <ArrowLeft size={16} /> Back to dashboard
      </Link>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* MAIN COLUMN */}
        <div className="lg:col-span-2 space-y-6">
          <CourseMediaPanel
            courseTitle={course.courseTitle || "Course"}
            thumbnailUrl={course.thumbnailUrl}
            introVideoUrl={course.introVideoUrl}
          />

          {/* Teacher video moved up here, right after the course
              media — teachers are the unique selling point, so
              "meet the teacher" is no longer buried below the
              course details. */}
          <TeacherProfileCard teacher={course.teacher} />

          <TeacherAvailabilityCalendar teacherId={course.teacherId} />

          <CourseInfoSection course={course} />

          <ReviewsSection courseId={course.id} />
        </div>

        {/* BOOKING SIDEBAR */}
        <div className="lg:col-span-1">
          {/* BookingPanel reads the query string (?mode=enroll&studentId=…
              from the post-demo survey), which needs a Suspense boundary. */}
          {course.groupClosed ? (
            <div className="rounded-2xl border border-pd-line bg-white p-5">
              <span className="grid size-11 place-items-center rounded-xl bg-pd-b50 text-pd-brand">
                <Lock size={20} />
              </span>
              <h2 className="mt-3 font-heading text-lg font-semibold text-pd-ink">
                This group is closed to new students
              </h2>
              <p className="mt-1 text-sm text-pd-ink2">{GROUP_CLOSED_JOIN_MESSAGE}</p>
              <p className="mt-2 text-[13px] text-pd-ink3">
                Already in this group? Your paid classes carry on as planned.
              </p>
              <Link href="/parent/group-classes" className={`${PD_BTN_PRI} mt-4 w-full`}>
                Browse group classes
              </Link>
            </div>
          ) : (
            <Suspense fallback={<div className="h-64 rounded-3xl bg-violet-50 animate-pulse" />}>
              <BookingPanel
                price={course.price}
                teacherId={course.teacherId}
                courseId={course.id}
                subject={course.subject}
                duration={course.duration}
                group={group}
              />
            </Suspense>
          )}
        </div>
      </div>

      <OtherCoursesByTeacher teacherName={teacherName} courses={otherCourses} />
    </div>
  );
}
