import { NextResponse } from "next/server";

import { requireTeacherId } from "@/features/teacher/server/auth";
import { createPresignedDownloadUrl } from "@/lib/s3";
import { displayName } from "@/features/shared/utils/displayName";
import { isGroupType } from "@/features/courses/utils/groupClass";
import {
  HomeworkError,
  deleteHomework,
  getHomeworkAssignmentForTeacher,
  updateHomework,
} from "@/features/shared/server/homework.service";

/**
 * GET
 *
 * One assignment with every student's copy: who has submitted (with a
 * short-lived download URL), who is still to submit, and any review.
 * For a group class the rows of the whole group come back together.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ homeworkId: string }> },
) {
  try {
    const { homeworkId } = await params;
    const teacher = await requireTeacherId(req);

    if ("error" in teacher) {
      return teacher.error;
    }

    const { anchor, rows } = await getHomeworkAssignmentForTeacher(teacher.teacherId, homeworkId);
    const course = rows[0]?.enrollment.course;

    const entries = await Promise.all(
      rows.map(async (row) => ({
        homeworkId: row.id,
        enrollmentId: row.enrollmentId,
        studentId: row.studentId,
        studentName: displayName(row.student),
        submission: row.submission
          ? {
              id: row.submission.id,
              status: row.submission.status,
              note: row.submission.note,
              feedback: row.submission.feedback,
              grade: row.submission.grade,
              submittedAt: row.submission.submittedAt.toISOString(),
              reviewedAt: row.submission.reviewedAt ? row.submission.reviewedAt.toISOString() : null,
              fileUrl: await createPresignedDownloadUrl(row.submission.fileKey),
            }
          : null,
      })),
    );

    entries.sort((a, b) => a.studentName.localeCompare(b.studentName));

    return NextResponse.json({
      success: true,
      assignment: {
        id: anchor.id,
        title: anchor.title,
        instructions: anchor.instructions,
        attachmentUrl: anchor.attachmentKey ? await createPresignedDownloadUrl(anchor.attachmentKey) : null,
        dueDate: anchor.dueDate ? anchor.dueDate.toISOString() : null,
        createdAt: anchor.createdAt.toISOString(),
        courseId: course?.id ?? null,
        courseTitle: course ? course.courseTitle || course.subject || "Course" : "Course",
        isGroup: Boolean(anchor.groupShareId) || isGroupType(course?.type),
      },
      entries,
    });
  } catch (error) {
    if (error instanceof HomeworkError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    console.error("Teacher homework detail GET error:", error);

    return NextResponse.json({ error: "Failed to load homework." }, { status: 500 });
  }
}

/**
 * PATCH { title?, instructions?, attachmentKey?, dueDate? }
 *
 * Edits a homework assignment the requesting Teacher owns.
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ homeworkId: string }> },
) {
  try {
    const { homeworkId } = await params;
    const teacher = await requireTeacherId(req);

    if ("error" in teacher) {
      return teacher.error;
    }

    const input = await req.json();

    const homework = await updateHomework(teacher.teacherId, homeworkId, {
      title: input.title,
      instructions: input.instructions,
      attachmentKey: input.attachmentKey,
      dueDate: input.dueDate,
    });

    return NextResponse.json({ success: true, homework });
  } catch (error) {
    if (error instanceof HomeworkError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    console.error("Teacher homework PATCH error:", error);

    return NextResponse.json({ error: "Failed to update homework." }, { status: 500 });
  }
}

/**
 * DELETE
 *
 * Removes a homework assignment (and its submission, if any) the
 * requesting Teacher owns.
 */
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ homeworkId: string }> },
) {
  try {
    const { homeworkId } = await params;
    const teacher = await requireTeacherId(req);

    if ("error" in teacher) {
      return teacher.error;
    }

    await deleteHomework(teacher.teacherId, homeworkId);

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof HomeworkError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    console.error("Teacher homework DELETE error:", error);

    return NextResponse.json({ error: "Failed to delete homework." }, { status: 500 });
  }
}
