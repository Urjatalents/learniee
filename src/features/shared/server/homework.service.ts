import { randomUUID } from "node:crypto";

import { prisma } from "@/lib/prisma";
import { HomeworkSubmissionStatus } from "@prisma/client";

import { listGroupMateEnrollments } from "@/features/shared/server/groupClass.service";
import { ACTIVE_ENROLLMENT_STATUSES } from "@/features/shared/utils/enrollmentStatus";
import {
  notifyHomeworkAssigned,
  notifyHomeworkSubmitted,
  notifyHomeworkGraded,
} from "@/features/shared/server/notificationTriggers.service";

/**
 * Homework module (added Sep 4, 2026) — deliberately a simple
 * "assign once, submit once" flow scoped to one Enrollment, not a
 * general LMS (Google Classroom was the reference, kept much
 * simpler per direct instruction). Shared between the Teacher and
 * Parent routes, same reasoning as enrollmentApproval.service.ts —
 * both roles act on the same underlying rows.
 *
 * Unlocked only once the Enrollment has actually cleared dual
 * approval (ACTIVE/LAPSED) — see ACTIVE_ENROLLMENT_STATUSES. A
 * PENDING_* or REJECTED/CANCELLED enrollment has no homework access
 * at all, on either side.
 */

export class HomeworkError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const homeworkInclude = {
  submission: true,
} as const;

/**
 * Loads the Enrollment and checks:
 *   1. it exists and belongs to this actor (teacher or parent)
 *   2. it's actually ACTIVE/LAPSED — homework is unlocked only once
 *      dual-approval has finished, same gate cycleProgress.service.ts
 *      uses for "mark session complete".
 * Throws HomeworkError otherwise. Returns the enrollment row (with
 * the ids needed to denormalize onto a new Homework row).
 */
async function requireActiveEnrollment(
  enrollmentId: string,
  actor: { role: "TEACHER"; teacherId: string } | { role: "PARENT"; parentId: string },
) {
  const enrollment = await prisma.enrollment.findUnique({
    where: { id: enrollmentId },
    select: {
      id: true,
      status: true,
      teacherId: true,
      parentId: true,
      studentId: true,
    },
  });

  if (!enrollment) {
    throw new HomeworkError("Enrollment not found.", 404);
  }

  const ownerId = actor.role === "TEACHER" ? enrollment.teacherId : enrollment.parentId;
  const actorId = actor.role === "TEACHER" ? actor.teacherId : actor.parentId;

  if (ownerId !== actorId) {
    throw new HomeworkError("This enrollment doesn't belong to your account.", 403);
  }

  if (!ACTIVE_ENROLLMENT_STATUSES.has(enrollment.status)) {
    throw new HomeworkError(
      "Homework unlocks once this enrollment is fully approved and active.",
      409,
    );
  }

  return enrollment;
}

/** How many students have handed in / been reviewed for one assignment. */
export interface HomeworkProgress {
  total: number;
  submitted: number;
  reviewed: number;
}

/** Longest grade the Teacher can type ("8/10", "A+", "Excellent"). */
const MAX_GRADE_LENGTH = 20;

/** Every homework assignment for an enrollment, newest first. Used by both roles once ownership is checked. */
export function listHomeworkForEnrollment(enrollmentId: string) {
  return prisma.homework.findMany({
    where: { enrollmentId },
    include: homeworkInclude,
    orderBy: { createdAt: "desc" },
  });
}

/**
 * The Teacher's homework list for one enrollment. Each row also carries
 * `progress`: for a group class that is the whole group (rows sharing a
 * `groupShareId`), otherwise just this student.
 */
export async function listHomeworkForTeacherEnrollment(
  enrollmentId: string,
  teacherId: string,
) {
  await requireActiveEnrollment(enrollmentId, { role: "TEACHER", teacherId });

  const rows = await listHomeworkForEnrollment(enrollmentId);
  const shareIds = [...new Set(rows.flatMap((row) => (row.groupShareId ? [row.groupShareId] : [])))];

  const siblings = shareIds.length
    ? await prisma.homework.findMany({
        where: { teacherId, groupShareId: { in: shareIds } },
        select: { groupShareId: true, submission: { select: { status: true } } },
      })
    : [];

  const byShare = new Map<string, HomeworkProgress>();

  for (const sibling of siblings) {
    if (!sibling.groupShareId) continue;

    const progress = byShare.get(sibling.groupShareId) ?? { total: 0, submitted: 0, reviewed: 0 };

    progress.total += 1;
    if (sibling.submission) progress.submitted += 1;
    if (sibling.submission?.status === HomeworkSubmissionStatus.REVIEWED) progress.reviewed += 1;

    byShare.set(sibling.groupShareId, progress);
  }

  return rows.map((row) => ({
    ...row,
    progress:
      (row.groupShareId ? byShare.get(row.groupShareId) : undefined) ?? {
        total: 1,
        submitted: row.submission ? 1 : 0,
        reviewed: row.submission?.status === HomeworkSubmissionStatus.REVIEWED ? 1 : 0,
      },
  }));
}

export async function listHomeworkForParentEnrollment(
  enrollmentId: string,
  parentId: string,
) {
  await requireActiveEnrollment(enrollmentId, { role: "PARENT", parentId });
  return listHomeworkForEnrollment(enrollmentId);
}

/**
 * Every homework the teacher has assigned, across all their enrollments,
 * newest first — one row per assignment (each is per student), with the
 * course and student it belongs to. Powers the My classes > Homework tab.
 */
export function listHomeworkOverviewForTeacher(teacherId: string) {
  return prisma.homework.findMany({
    where: { teacherId },
    orderBy: { createdAt: "desc" },
    take: 500,
    include: {
      submission: true,
      student: { select: { firstName: true, lastName: true, visibleName: true } },
      enrollment: {
        select: { course: { select: { id: true, courseTitle: true, subject: true } } },
      },
    },
  });
}

/**
 * Every homework assigned to this parent's students, across all enrollments,
 * newest first — with the course and student each belongs to. Powers the
 * My Classes > Homework tab.
 */
export function listHomeworkOverviewForParent(parentId: string) {
  return prisma.homework.findMany({
    where: { parentId },
    orderBy: { createdAt: "desc" },
    take: 500,
    include: {
      submission: true,
      student: { select: { firstName: true, lastName: true, visibleName: true } },
      enrollment: {
        select: { course: { select: { id: true, courseTitle: true, subject: true } } },
      },
    },
  });
}

export interface CreateHomeworkInput {
  enrollmentId: string;
  title: string;
  instructions?: string;
  attachmentKey?: string;
  dueDate?: string;
}

/** Teacher assigns new homework on an active enrollment. */
export async function createHomework(teacherId: string, input: CreateHomeworkInput) {
  const title = input.title?.trim();

  if (!title) {
    throw new HomeworkError("Title is required.");
  }

  const enrollment = await requireActiveEnrollment(input.enrollmentId, {
    role: "TEACHER",
    teacherId,
  });

  const data = {
    title,
    instructions: input.instructions?.trim() || null,
    attachmentKey: input.attachmentKey || null,
    dueDate: input.dueDate ? new Date(input.dueDate) : null,
  };

  // Group class (Nov 2026): homework goes to every student of the group — one
  // row per student's enrollment, tied together by `groupShareId` so an edit
  // or delete reaches all of them. Each student submits their own work.
  const mates = (await listGroupMateEnrollments(enrollment.id, ACTIVE_ENROLLMENT_STATUSES)).filter(
    (mate) => mate.teacherId === teacherId,
  );

  if (mates.length > 1) {
    const groupShareId = randomUUID();

    const rows = await prisma.$transaction(
      mates.map((mate) =>
        prisma.homework.create({
          data: {
            ...data,
            enrollmentId: mate.id,
            teacherId: mate.teacherId,
            parentId: mate.parentId,
            studentId: mate.studentId,
            groupShareId,
          },
          include: homeworkInclude,
        }),
      ),
    );

    for (const row of rows) {
      await notifyHomeworkAssigned(row.id);
    }

    // The teacher's own enrollment row (always present: the caller is in the group).
    return rows.find((row) => row.enrollmentId === enrollment.id) ?? rows[0];
  }

  const created = await prisma.homework.create({
    data: {
      ...data,
      enrollmentId: enrollment.id,
      teacherId: enrollment.teacherId,
      parentId: enrollment.parentId,
      studentId: enrollment.studentId,
    },
    include: homeworkInclude,
  });

  await notifyHomeworkAssigned(created.id);

  return created;
}

async function requireOwnedHomework(homeworkId: string, teacherId: string) {
  const homework = await prisma.homework.findFirst({
    where: { id: homeworkId, teacherId },
  });

  if (!homework) {
    throw new HomeworkError("Homework not found, or doesn't belong to you.", 404);
  }

  return homework;
}

export interface UpdateHomeworkInput {
  title?: string;
  instructions?: string;
  attachmentKey?: string | null;
  dueDate?: string | null;
}

/** Teacher edits their own homework (title/instructions/attachment/due date). */
export async function updateHomework(
  teacherId: string,
  homeworkId: string,
  input: UpdateHomeworkInput,
) {
  const homework = await requireOwnedHomework(homeworkId, teacherId);

  if (input.title !== undefined && !input.title.trim()) {
    throw new HomeworkError("Title can't be empty.");
  }

  const data = {
    title: input.title !== undefined ? input.title.trim() : undefined,
    instructions:
      input.instructions !== undefined ? input.instructions.trim() || null : undefined,
    attachmentKey: input.attachmentKey !== undefined ? input.attachmentKey : undefined,
    dueDate:
      input.dueDate !== undefined ? (input.dueDate ? new Date(input.dueDate) : null) : undefined,
  };

  // Group class: the same edit reaches every student's copy.
  if (homework.groupShareId) {
    await prisma.homework.updateMany({
      where: { groupShareId: homework.groupShareId, teacherId },
      data,
    });
  }

  return prisma.homework.update({
    where: { id: homework.id },
    data,
    include: homeworkInclude,
  });
}

/**
 * One assignment as the Teacher manages it: the assignment itself plus every
 * student's copy (a group class has one row per student, an individual class
 * just one) with their submission, so "submitted" and "still to submit" come
 * from the same list. Returns the rows sorted by student name.
 */
export async function getHomeworkAssignmentForTeacher(teacherId: string, homeworkId: string) {
  const anchor = await requireOwnedHomework(homeworkId, teacherId);

  const rows = await prisma.homework.findMany({
    where: anchor.groupShareId
      ? { groupShareId: anchor.groupShareId, teacherId }
      : { id: anchor.id, teacherId },
    include: {
      submission: true,
      student: { select: { firstName: true, lastName: true, visibleName: true } },
      enrollment: {
        select: {
          status: true,
          course: { select: { id: true, courseTitle: true, subject: true, type: true } },
        },
      },
    },
  });

  return { anchor, rows };
}

/** Teacher deletes their own homework (submission cascades with it). */
export async function deleteHomework(teacherId: string, homeworkId: string) {
  const homework = await requireOwnedHomework(homeworkId, teacherId);

  // Group class: removing it removes every student's copy.
  if (homework.groupShareId) {
    await prisma.homework.deleteMany({
      where: { groupShareId: homework.groupShareId, teacherId },
    });

    return;
  }

  await prisma.homework.delete({ where: { id: homework.id } });
}

export interface SubmitHomeworkInput {
  fileKey: string;
  note?: string;
}

/**
 * Parent (on the Student's behalf) submits — or resubmits, this is
 * an upsert — their work for one Homework row. Resubmitting always
 * resets status back to SUBMITTED, clearing any prior feedback/
 * review timestamp, so the Teacher knows there's new work to look
 * at.
 */
export async function submitHomework(
  parentId: string,
  homeworkId: string,
  input: SubmitHomeworkInput,
) {
  if (!input.fileKey) {
    throw new HomeworkError("A submission file is required.");
  }

  const homework = await prisma.homework.findFirst({
    where: { id: homeworkId, parentId },
  });

  if (!homework) {
    throw new HomeworkError("Homework not found, or doesn't belong to your account.", 404);
  }

  const enrollment = await prisma.enrollment.findUnique({
    where: { id: homework.enrollmentId },
    select: { status: true },
  });

  if (!enrollment || !ACTIVE_ENROLLMENT_STATUSES.has(enrollment.status)) {
    throw new HomeworkError(
      "This enrollment is no longer active — you can't submit homework here.",
      409,
    );
  }

  const submission = await prisma.homeworkSubmission.upsert({
    where: { homeworkId },
    create: {
      homeworkId,
      fileKey: input.fileKey,
      note: input.note?.trim() || null,
    },
    update: {
      fileKey: input.fileKey,
      note: input.note?.trim() || null,
      status: HomeworkSubmissionStatus.SUBMITTED,
      feedback: null,
      grade: null,
      reviewedAt: null,
      submittedAt: new Date(),
    },
  });

  await notifyHomeworkSubmitted(homeworkId);

  return submission;
}

export interface ReviewSubmissionInput {
  feedback?: string;
  /** Optional short grade, free text ("8/10", "A"). */
  grade?: string;
}

/** Teacher marks a submission reviewed, optionally with short feedback and a grade. */
export async function reviewSubmission(
  teacherId: string,
  homeworkId: string,
  input: ReviewSubmissionInput,
) {
  const homework = await requireOwnedHomework(homeworkId, teacherId);
  const grade = input.grade?.trim() || null;

  if (grade && grade.length > MAX_GRADE_LENGTH) {
    throw new HomeworkError(`Grade can be at most ${MAX_GRADE_LENGTH} characters.`);
  }

  const submission = await prisma.homeworkSubmission.findUnique({
    where: { homeworkId: homework.id },
  });

  if (!submission) {
    throw new HomeworkError("No submission to review yet.", 404);
  }

  const reviewed = await prisma.homeworkSubmission.update({
    where: { homeworkId: homework.id },
    data: {
      status: HomeworkSubmissionStatus.REVIEWED,
      feedback: input.feedback?.trim() || null,
      grade,
      reviewedAt: new Date(),
    },
  });

  await notifyHomeworkGraded(homework.id);

  return reviewed;
}
