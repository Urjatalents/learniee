import type { GroupRegistrationState } from "./groupClass";

/**
 * Shape of the Teacher's "where does this group stand" panel
 * (`getTeacherGroupStatus`). Plain data, shared by the server and the screen.
 */

export type GroupHeadline =
  | "NOT_APPROVED"
  | "CLOSING"
  | "REGISTRATION_NOT_OPEN"
  | "REGISTRATION_ONGOING"
  | "REGISTRATION_CLOSED";

export type GroupRunState = "NOT_STARTED" | "RUNNING" | "ENDED";

export interface TeacherGroupStatus {
  headline: GroupHeadline;
  registration: {
    state: GroupRegistrationState;
    /** "YYYY-MM-DD"; null when the group has no registration window. */
    opensOn: string | null;
    /** The real last registration day; null = open-ended. */
    closesOn: string | null;
  };
  seats: { taken: number; held: number; max: number | null; full: boolean };
  waitlist: { limit: number | null; queued: number; open: boolean; reopened: boolean };
  run: { state: GroupRunState; startDate: string | null; endDate: string | null; recurring: boolean };
  /** Recurring groups only: null when not applicable. */
  continuation: "PENDING" | "CONTINUING" | "CLOSING" | null;
}
