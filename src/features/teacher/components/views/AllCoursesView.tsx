"use client";

import { useApprovedCourses } from "@/features/parent/hooks/useApprovedCourses";
import { Tag } from "@/features/parent/components/home/HomeBits";
import CourseBrowser from "@/features/shared/components/courses/CourseBrowser";
import CourseCard from "@/features/shared/components/courses/CourseCard";

/**
 * "All courses" tab of /teacher/courses: every approved course on the platform,
 * the same list Parents browse, read-only. Data: GET /api/teacher/all-courses.
 */
export default function AllCoursesView() {
  const { courses, loading, error } = useApprovedCourses("/api/teacher/all-courses");

  return (
    <CourseBrowser
      courses={courses}
      loading={loading}
      error={error}
      renderCourse={(course) => (
        <CourseCard
          key={course.id}
          course={course}
          badge={
            course.isOwn ? (
              <Tag tone="violet" className="relative">
                Your course
              </Tag>
            ) : undefined
          }
        />
      )}
    />
  );
}
