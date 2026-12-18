"use client";

import { use } from "react";

import TeacherHomeworkDetail from "@/features/teacher/components/homework/TeacherHomeworkDetail";

/** One homework: submissions, who is still to submit, last date and optional grading. */
export default function TeacherHomeworkDetailPage({
  params,
}: {
  params: Promise<{ homeworkId: string }>;
}) {
  const { homeworkId } = use(params);

  return (
    <div className="mx-auto max-w-[900px] px-4 pb-12 pt-6 sm:px-6 sm:pt-8">
      <TeacherHomeworkDetail homeworkId={homeworkId} />
    </div>
  );
}
