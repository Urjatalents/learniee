import "server-only";

import { prisma } from "@/lib/prisma";
import { logActivity } from "@/features/shared/server/activityLog.service";
import {
  LIVE_ENROLLMENT_STATUSES,
  OPEN_LEDGER_STATUSES,
} from "@/features/admin/server/ratingBoard.service";

export class TeacherCourseDeleteError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

/**
 * A Teacher deletes one of their own courses. Same safety rules as the
 * Admin delete: refused while a parent has a live enrollment in it or a
 * payout for it is unfinished. The `where` always includes `teacherId`,
 * so a teacher can never delete another teacher's course.
 */
export async function deleteOwnCourse(input: { teacherId: string; courseId: string }) {
  const course = await prisma.course.findFirst({
    where: { id: input.courseId, teacherId: input.teacherId },
    select: { id: true, courseTitle: true },
  });

  if (!course) throw new TeacherCourseDeleteError("Course not found.", 404);

  const [live, openPayouts] = await Promise.all([
    prisma.enrollment.count({
      where: { courseId: course.id, status: { in: LIVE_ENROLLMENT_STATUSES } },
    }),
    prisma.tuitionLedgerEntry.count({
      where: { courseId: course.id, payoutStatus: { in: OPEN_LEDGER_STATUSES } },
    }),
  ]);

  if (live > 0) {
    throw new TeacherCourseDeleteError(
      `This course still has ${live} live enrollment${live === 1 ? "" : "s"}. Finish or cancel them first.`,
      409,
    );
  }

  if (openPayouts > 0) {
    throw new TeacherCourseDeleteError(
      `This course has ${openPayouts} unfinished payout${openPayouts === 1 ? "" : "s"}. Wait until they are settled.`,
      409,
    );
  }

  await prisma.course.delete({ where: { id: course.id } });

  const title = course.courseTitle?.trim() || "Untitled course";

  await logActivity({
    action: "COURSE_DELETED",
    actorRole: "TEACHER",
    actorId: input.teacherId,
    description: `Course "${title}" deleted by its Teacher.`,
    metadata: { courseId: course.id, teacherId: input.teacherId, title },
  });
}
