import { NextResponse } from "next/server";

import { requireParentId } from "@/features/parent/server/auth";
import {
  getParentWaitlist,
  joinWaitlist,
  leaveWaitlist,
  WaitlistError,
} from "@/features/shared/server/groupWaitlist.service";

/**
 * Group-class waitlist for the logged-in parent.
 *   GET    — queue size, free seats and this parent's positions
 *   POST   — { studentId } join
 *   DELETE — { studentId } leave
 */

type Context = { params: Promise<{ courseId: string }> };

function failure(error: unknown) {
  if (error instanceof WaitlistError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }

  console.error("Parent waitlist error:", error);

  return NextResponse.json({ error: "Something went wrong with the waitlist." }, { status: 500 });
}

export async function GET(req: Request, { params }: Context) {
  try {
    const parent = await requireParentId(req);
    if ("error" in parent) return parent.error;

    const { courseId } = await params;

    return NextResponse.json({ success: true, ...(await getParentWaitlist(parent.parentId, courseId)) });
  } catch (error) {
    return failure(error);
  }
}

async function change(req: Request, { params }: Context, action: typeof joinWaitlist) {
  try {
    const parent = await requireParentId(req);
    if ("error" in parent) return parent.error;

    const { courseId } = await params;
    const body = await req.json().catch(() => null);
    const studentId = typeof body?.studentId === "string" ? body.studentId : "";

    if (!studentId) {
      return NextResponse.json({ error: "Pick a child first." }, { status: 400 });
    }

    await action(parent.parentId, courseId, studentId);

    return NextResponse.json({ success: true });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(req: Request, context: Context) {
  return change(req, context, joinWaitlist);
}

export async function DELETE(req: Request, context: Context) {
  return change(req, context, leaveWaitlist);
}
