"use client";

import Link from "next/link";
import { Plus } from "lucide-react";

import { BTN_PRI, BTN_TXT, Section } from "@/features/parent/components/home/HomeBits";
import { GridSkeleton } from "@/features/parent/components/courses/pdUi";
import TeacherCourseCard, {
  TEACHER_COURSE_GRID,
} from "@/features/teacher/components/courses/TeacherCourseCard";
import { useTeacherCourses } from "@/features/courses/hooks/useTeacherCourses";

/** "Your courses" on Teacher Home: the same course card as the Courses pages. */
export default function TeacherCourseTiles() {
  const { courses, loading } = useTeacherCourses();

  return (
    <Section
      id="home-courses"
      title="Your courses"
      action={
        <Link href="/teacher/courses" className={BTN_TXT}>
          Manage
        </Link>
      }
    >
      {loading ? (
        <GridSkeleton count={3} height={320} />
      ) : courses.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-pd-line2 bg-white px-4 py-8 text-center">
          <p className="text-sm text-pd-ink3">You haven&apos;t created any courses yet.</p>
          <Link href="/teacher/course-management/new" className={`${BTN_PRI} !h-[42px] !px-4 !text-sm`}>
            <Plus size={16} />
            Create your first course
          </Link>
        </div>
      ) : (
        <div className={TEACHER_COURSE_GRID}>
          {courses.slice(0, 4).map((c) => (
            <TeacherCourseCard key={c.id} course={c} />
          ))}
        </div>
      )}
    </Section>
  );
}
