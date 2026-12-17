export interface MovedClassesData {
  classes: { sessionId: string; originalStartsAt: string | null; lastDate: string }[];
  /** "YYYY-MM-DD" range shown on the calendar. */
  firstDate: string;
  lastDate: string;
  /** False = the teacher has no weekly windows yet, so any time is accepted. */
  hasWindows: boolean;
  /** Free start times ("HH:mm", IST) per date. */
  days: Record<string, string[]>;
  takenDates: string[];
}
