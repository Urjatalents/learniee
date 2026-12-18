import { CalendarClock } from "lucide-react";

const MS_PER_DAY = 86_400_000;

function formatDue(value: string) {
  return new Date(value).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * The last date for submitting a homework, always shown the same way for
 * Teacher and Parent. Turns amber in the last 2 days and red once passed
 * (unless the work is already handed in).
 */
export default function HomeworkDueBadge({
  dueDate,
  submitted = false,
}: {
  dueDate: string | null;
  /** The student has already submitted, so lateness no longer matters. */
  submitted?: boolean;
}) {
  if (!dueDate) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-500">
        <CalendarClock size={13} />
        No last date set
      </span>
    );
  }

  const due = new Date(dueDate);
  const endOfDueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate() + 1).getTime();
  const msLeft = endOfDueDay - Date.now();

  let tone = "bg-violet-50 text-violet-700 border-violet-100";
  let note = "";

  if (!submitted) {
    if (msLeft <= 0) {
      tone = "bg-red-50 text-red-700 border-red-200";
      note = " · Overdue";
    } else if (msLeft <= 2 * MS_PER_DAY) {
      tone = "bg-amber-50 text-amber-800 border-amber-200";
      note = msLeft <= MS_PER_DAY ? " · Due today" : " · Due soon";
    }
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${tone}`}
    >
      <CalendarClock size={13} />
      Last date to submit: {formatDue(dueDate)}
      {note}
    </span>
  );
}
