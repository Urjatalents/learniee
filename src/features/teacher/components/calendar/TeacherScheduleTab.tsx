"use client";

import { useMemo } from "react";

import type { CalEvent } from "@/features/parent/components/calendar/calendarLogic";
import Planner from "@/features/shared/components/planner/Planner";
import {
  teacherDemoToEvent,
  teacherOccurrenceToEvent,
} from "@/features/teacher/components/calendar/teacherCalendarLogic";
import { useTeacherAvailability } from "@/features/teacher/hooks/useAvailability";
import { useTeacherDemoBookings } from "@/features/teacher/hooks/useDemoBookings";

/**
 * Teacher Calendar → Schedule: day / week / month / agenda planner with free
 * time shaded, group classes merged into one block and overlaps flagged.
 */
export default function TeacherScheduleTab() {
  const { bookings } = useTeacherDemoBookings();
  const { slots } = useTeacherAvailability();

  const demos = useMemo(
    () => bookings.map(teacherDemoToEvent).filter((e): e is CalEvent => e !== null),
    [bookings],
  );

  return <Planner role="teacher" toEvent={teacherOccurrenceToEvent} demos={demos} availability={slots} />;
}
