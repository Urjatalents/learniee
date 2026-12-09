import { NextResponse } from "next/server";

import { requireTeacherId } from "@/features/teacher/server/auth";
import {
  loadRescheduleOptions,
  RescheduleRequestError,
} from "@/features/shared/server/rescheduleRequest.service";

/**
 * GET ?date=YYYY-MM-DD — the start times this class can be moved to on that
 * date: only time the teacher is free for the whole class (Patch 5).
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  try {
    const { sessionId } = await params;

    const teacher = await requireTeacherId(req);
    if ("error" in teacher) return teacher.error;

    const date = new URL(req.url).searchParams.get("date");

    if (!date) {
      return NextResponse.json({ error: "A date is required." }, { status: 400 });
    }

    const options = await loadRescheduleOptions({
      sessionId,
      actorRole: "TEACHER",
      actorId: teacher.teacherId,
      date,
    });

    return NextResponse.json({ success: true, ...options });
  } catch (error) {
    if (error instanceof RescheduleRequestError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    console.error("Teacher reschedule options GET error:", error);

    return NextResponse.json({ error: "Failed to load the free times." }, { status: 500 });
  }
}
