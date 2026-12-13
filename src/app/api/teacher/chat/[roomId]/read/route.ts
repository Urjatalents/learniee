import { NextResponse } from "next/server";

import { requireTeacherId } from "@/features/teacher/server/auth";
import { ChatError, markRoomRead } from "@/features/chat/server/chat.service";

/**
 * POST { upTo?: ISO timestamp }
 *
 * Marks this room read for the logged-in teacher up to the newest message
 * they have seen. Drives the unread count in the Messages inbox.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  try {
    const { roomId } = await params;
    const teacher = await requireTeacherId(req);

    if ("error" in teacher) {
      return teacher.error;
    }

    const input = await req.json().catch(() => ({}));
    const upTo = typeof input?.upTo === "string" ? new Date(input.upTo) : undefined;

    await markRoomRead(roomId, { role: "TEACHER", actorId: teacher.teacherId }, upTo);

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof ChatError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    console.error("Teacher chat read POST error:", error);

    return NextResponse.json({ error: "Failed to mark as read." }, { status: 500 });
  }
}
