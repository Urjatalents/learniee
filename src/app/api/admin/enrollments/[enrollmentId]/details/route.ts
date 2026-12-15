import { NextResponse } from "next/server";

import { getAdminEnrollmentDetails } from "@/features/teacher/server/enrollmentDetails.service";
import { requireAdmin } from "@/lib/verifyAdmin";

/** GET — exact class dates and child details for one enrollment (Admin, signature-verified). */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ enrollmentId: string }> },
) {
  try {
    const admin = await requireAdmin();

    if (!admin) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { enrollmentId } = await params;
    const details = await getAdminEnrollmentDetails(enrollmentId);

    if (!details) {
      return NextResponse.json({ error: "Enrollment not found." }, { status: 404 });
    }

    return NextResponse.json({ success: true, details });
  } catch (error) {
    console.error("Admin enrollment details GET error:", error);

    return NextResponse.json({ error: "Failed to load the details." }, { status: 500 });
  }
}
