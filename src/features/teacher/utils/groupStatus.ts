import {
  groupLastRegistrationKey,
  groupRegistrationState,
  isGroupJoinMode,
  isGroupMode,
} from "@/features/courses/utils/groupClass";
import { toDateKey, todayInPlatformTz } from "@/lib/platformTime";
import type { GroupStatus } from "@/features/teacher/types/myClasses";

export interface GroupStatusInput {
  days: number[];
  mode: string | null;
  joinMode: string | null;
  startDate: Date | null;
  endDate: Date | null;
  regStartDate: Date | null;
  regEndDate: Date | null;
  /** The teacher answered "No" to continuing the group. */
  closeDecided: boolean;
  activeStudents: number;
  /** A class of this group has already started. */
  hasStarted: boolean;
  hasUpcoming: boolean;
}

const dayKey = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);

/** The one tag shown under a group's tracker. */
export function getGroupStatus(input: GroupStatusInput, now: Date): GroupStatus {
  const today = todayInPlatformTz(now);
  const endKey = dayKey(input.endDate);
  const running = input.hasUpcoming || input.activeStudents > 0;

  if (input.closeDecided) return input.hasUpcoming ? "CLOSING" : "CLOSED";
  if (endKey && endKey < toDateKey(today) && !input.hasUpcoming) return "CLOSED";
  if (input.hasStarted && running) return "ONGOING";

  const registration = groupRegistrationState(
    dayKey(input.regStartDate),
    groupLastRegistrationKey({
      days: input.days,
      mode: isGroupMode(input.mode) ? input.mode : null,
      joinMode: isGroupJoinMode(input.joinMode) ? input.joinMode : null,
      startDate: dayKey(input.startDate),
      endDate: endKey,
      regEndDate: dayKey(input.regEndDate),
    }),
    today,
  );

  if (registration === "NOT_OPEN") return "OPENING_SOON";
  if (registration === "OPEN") return "REGISTRATION";

  return running ? "STARTING_SOON" : "CLOSED";
}
