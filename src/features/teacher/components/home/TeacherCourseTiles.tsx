"use client";

import Link from "next/link";
import { Plus } from "lucide-react";

import { BTN_PRI, Section } from "@/features/parent/components/home/HomeBits";
import { GridSkeleton } from "@/features/parent/components/courses/pdUi";
import TeacherCourseCard from "@/features/teacher/components/courses/TeacherCourseCard";
import { useTeacherCourses } from "@/features/courses/hooks/useTeacherCourses";

/** "Your courses" on Teacher Home: the same course card as the Courses pages. */
export default function TeacherCourseTiles() {
  const { courses, loading } = useTeacherCourses();

  return (
    <Section
      id="home-courses"
      title="Your courses"
      action={
        <Link
          href="/teacher/courses"
          className="rounded-lg px-2 py-1 font-sans text-[13px] font-semibold text-pd-brand hover:bg-pd-b50"
        >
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
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,210px),1fr))] gap-3">
          {courses.slice(0, 3).map((c) => (
            <TeacherCourseCard key={c.id} course={c} compact />
          ))}
        </div>
      )}
    </Section>
  );
}
