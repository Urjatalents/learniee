import { NextResponse } from "next/server";

import { requireParentId } from "@/features/parent/server/auth";
import { createPresignedDownloadUrl } from "@/lib/s3";
import { displayName } from "@/features/shared/utils/displayName";
import {
  HomeworkError,
  listHomeworkOverviewForParent,
} from "@/features/shared/server/homework.service";

/**
 * GET — every homework assigned to this parent's students (all courses),
 * newest first. Each row carries its course, student and — if submitted —
 * the submission, with short-lived download URLs for both files.
 */
export async function GET(req: Request) {
  try {
    const parent = await requireParentId(req);

    if ("error" in parent) {
      return parent.error;
    }

    const rows = await listHomeworkOverviewForParent(parent.parentId);

    const homeworks = await Promise.all(
      rows.map(async (hw) => ({
        id: hw.id,
        enrollmentId: hw.enrollmentId,
        title: hw.title,
        instructions: hw.instructions,
        attachmentKey: hw.attachmentKey,
        attachmentUrl: hw.attachmentKey ? await createPresignedDownloadUrl(hw.attachmentKey) : null,
        dueDate: hw.dueDate ? hw.dueDate.toISOString() : null,
        createdAt: hw.createdAt.toISOString(),
        studentId: hw.studentId,
        studentName: displayName(hw.student),
        courseId: hw.enrollment.course.id,
        courseTitle: hw.enrollment.course.courseTitle,
        subject: hw.enrollment.course.subject,
        submission: hw.submission
          ? {
              id: hw.submission.id,
              fileKey: hw.submission.fileKey,
              fileUrl: await createPresignedDownloadUrl(hw.submission.fileKey),
              note: hw.submission.note,
              status: hw.submission.status,
              feedback: hw.submission.feedback,
              grade: hw.submission.grade,
              submittedAt: hw.submission.submittedAt.toISOString(),
              reviewedAt: hw.submission.reviewedAt ? hw.submission.reviewedAt.toISOString() : null,
            }
          : null,
      })),
    );

    return NextResponse.json({ success: true, homeworks });
  } catch (error) {
    if (error instanceof HomeworkError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    console.error("Parent homework overview error:", error);

    return NextResponse.json({ error: "Failed to load homework." }, { status: 500 });
  }
}
