import { NextResponse } from "next/server";

import { requireParentId } from "@/features/parent/server/auth";
import { countGroupSeats } from "@/features/parent/server/enrollment/group";
import {
  GroupWaitlistError,
  advanceGroupWaitlistSafely,
  getGroupWaitlistCounts,
  getMyWaitlistEntries,
  getWaitlistWindowForCourse,
  joinGroupWaitlist,
  leaveGroupWaitlist,
} from "@/features/shared/server/groupWaitlist.service";
import { prisma } from "@/lib/prisma";

type Ctx = { params: Promise<{ courseId: string }> };

function errorResponse(error: unknown, label: string, fallback: string) {
  if (error instanceof GroupWaitlistError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }

  console.error(label, error);

  return NextResponse.json({ error: fallback }, { status: 500 });
}

/**
 * GET — the waitlist for one group course as this Parent sees it: the
 * Teacher's limit, how many are queued, and this Parent's own children on
 * it (place in line, or the seat offer and when it runs out).
 */
export async function GET(req: Request, { params }: Ctx) {
  try {
    const parent = await requireParentId(req);

    if ("error" in parent) return parent.error;

    const { courseId } = await params;

    const course = await prisma.course.findFirst({
      where: { id: courseId, status: "APPROVED" },
      select: { groupWaitlistLimit: true },
    });

    if (!course) {
      return NextResponse.json({ error: "Course not found." }, { status: 404 });
    }

    // Move the queue along first so an expired offer or a freed seat shows correctly.
    await advanceGroupWaitlistSafely(courseId);

    const [counts, mine, seatsTaken, waitlistWindow] = await Promise.all([
      getGroupWaitlistCounts([courseId]),
      getMyWaitlistEntries(parent.parentId, courseId),
      countGroupSeats(courseId),
      getWaitlistWindowForCourse(courseId),
    ]);

    return NextResponse.json({
      success: true,
      limit: course.groupWaitlistLimit,
      seatsTaken,
      count: counts.get(courseId)?.count ?? 0,
      offered: counts.get(courseId)?.offered ?? 0,
      /** False once registration has ended (until the teacher continues the group). */
      open: waitlistWindow.open,
      /** Open only because the teacher continued the group after registration ended. */
      reopened: waitlistWindow.reopened,
      mine,
    });
  } catch (error) {
    return errorResponse(error, "Parent waitlist GET error:", "Failed to load the waitlist.");
  }
}

/** POST { studentId } — join the waitlist of a full group. */
export async function POST(req: Request, { params }: Ctx) {
  try {
    const parent = await requireParentId(req);

    if ("error" in parent) return parent.error;

    const { courseId } = await params;
    const body = (await req.json().catch(() => null)) as { studentId?: unknown } | null;
    const studentId = typeof body?.studentId === "string" ? body.studentId : "";

    if (!studentId) {
      return NextResponse.json({ error: "Choose a child first." }, { status: 400 });
    }

    const mine = await joinGroupWaitlist(parent.parentId, courseId, studentId);

    return NextResponse.json({ success: true, mine }, { status: 201 });
  } catch (error) {
    return errorResponse(error, "Parent waitlist POST error:", "Failed to join the waitlist.");
  }
}

/** DELETE ?studentId=… — leave the waitlist (a held seat offer goes to the next parent). */
export async function DELETE(req: Request, { params }: Ctx) {
  try {
    const parent = await requireParentId(req);

    if ("error" in parent) return parent.error;

    const { courseId } = await params;
    const studentId = new URL(req.url).searchParams.get("studentId") ?? "";

    if (!studentId) {
      return NextResponse.json({ error: "Choose a child first." }, { status: 400 });
    }

    const mine = await leaveGroupWaitlist(parent.parentId, courseId, studentId);

    return NextResponse.json({ success: true, mine });
  } catch (error) {
    return errorResponse(error, "Parent waitlist DELETE error:", "Failed to leave the waitlist.");
  }
}
