import { NextResponse } from "next/server";

import { requireParentId } from "@/features/parent/server/auth";
import {
  getTeacherFreeTime,
  loadTeacherFreeMonth,
} from "@/features/shared/server/teacherFreeTime.service";
import { parseDateKey } from "@/lib/platformTime";

/**
 * GET — a Teacher's FREE time (weekly windows minus classes already booked),
 * so the booking screens only offer times that are really open.
 *
 * Optional `?date=YYYY-MM-DD` narrows it to that one date (IST): it also
 * removes demos, one-off classes, approved leave and time already past.
 * Optional `?month=YYYY-MM` returns the same date-accurate free time for
 * every date of that month (`{ hasWindows, days }`), for the course calendar.
 * Parents never get the teacher's raw windows from here.
 */
export async function GET(
  req: Request,
  { params }: { params: Promise<{ teacherId: string }> },
) {
  try {
    const parent = await requireParentId(req);
    if ("error" in parent) return parent.error;

    const { teacherId } = await params;
    const query = new URL(req.url).searchParams;

    const monthParam = query.get("month");
    if (monthParam !== null) {
      const first = parseDateKey(`${monthParam}-01`);
      if (!first) {
        return NextResponse.json({ error: "That month isn't valid (use YYYY-MM)." }, { status: 400 });
      }

      const result = await loadTeacherFreeMonth(teacherId, { year: first.year, month: first.month });
      return NextResponse.json({ success: true, ...result });
    }

    const dateParam = query.get("date");
    const date = dateParam ? parseDateKey(dateParam) : undefined;

    if (dateParam && !date) {
      return NextResponse.json({ error: "That date isn't valid (use YYYY-MM-DD)." }, { status: 400 });
    }

    const slots = await getTeacherFreeTime(teacherId, { date: date ?? undefined });

    return NextResponse.json({ success: true, slots });
  } catch (error) {
    console.error("Parent teacher free-time GET error:", error);
    return NextResponse.json({ error: "Failed to load availability." }, { status: 500 });
  }
}
