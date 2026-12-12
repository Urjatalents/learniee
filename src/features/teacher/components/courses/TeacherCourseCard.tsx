import type { Course } from "@/features/courses/hooks/useTeacherCourses";

import CourseCard from "@/features/shared/components/courses/CourseCard";
import { Tag } from "@/features/parent/components/home/HomeBits";

import { formatCreated } from "./courseDisplay";

/** One of the Teacher's own courses: the shared card plus status, created date and active students. */
export default function TeacherCourseCard({ course }: { course: Course }) {
  const approved = course.status === "APPROVED";

  return (
    <CourseCard
      course={course}
      badge={
        <Tag tone={approved ? "green" : "amber"} className="relative">
          {approved ? "Approved" : "Under review"}
        </Tag>
      }
      extraRows={[["Created", formatCreated(course.createdAt)]]}
      action={<span className="text-[13px] text-pd-ink3">{course.activeStudents ?? 0} active</span>}
    />
  );
}
