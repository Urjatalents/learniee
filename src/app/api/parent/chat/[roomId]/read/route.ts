import { NextResponse } from "next/server";

import { requireParentId } from "@/features/parent/server/auth";
import { ChatError, markRoomRead } from "@/features/chat/server/chat.service";

/**
 * POST { upTo?: ISO timestamp }
 *
 * Marks this room read for the logged-in parent up to the newest message
 * they have seen. Drives the unread count in the Messages inbox.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ roomId: string }> },
) {
  try {
    const { roomId } = await params;
    const parent = await requireParentId(req);

    if ("error" in parent) {
      return parent.error;
    }

    const input = await req.json().catch(() => ({}));
    const upTo = typeof input?.upTo === "string" ? new Date(input.upTo) : undefined;

    await markRoomRead(roomId, { role: "PARENT", actorId: parent.parentId }, upTo);

    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof ChatError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    console.error("Parent chat read POST error:", error);

    return NextResponse.json({ error: "Failed to mark as read." }, { status: 500 });
  }
}
