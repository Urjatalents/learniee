import { NextResponse } from "next/server";

import { requireVerifiedParentId } from "@/features/parent/server/verifiedAuth";
import { pickNewDate } from "@/features/shared/server/parentNoShow/pickNewDate";
import { RescheduleRequestError } from "@/features/shared/server/rescheduleRequest.service";
import { getSessionFlowState } from "@/features/shared/server/sessionFlow.service";
import { sessionFlowErrorResponse } from "@/features/shared/server/sessionFlowRoute";

/** POST { date: "YYYY-MM-DD", time: "HH:mm" } — new date for a held (missed) class. */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ sessionId: string }> },
) {
  try {
    const { sessionId } = await params;

    const parent = await requireVerifiedParentId(req);
    if ("error" in parent) return parent.error;

    const body = await req.json().catch(() => ({}));

    await pickNewDate({
      sessionId,
      parentId: parent.parentId,
      date: typeof body?.date === "string" ? body.date : "",
      time: typeof body?.time === "string" ? body.time : "",
    });

    const session = await getSessionFlowState(sessionId, { role: "PARENT", id: parent.parentId });

    return NextResponse.json({ success: true, session });
  } catch (error) {
    if (error instanceof RescheduleRequestError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    return sessionFlowErrorResponse(error, "Parent new date POST", "Failed to set the new date.");
  }
}
