import { formatChangeDate, type DateTimeChangeFields } from "@/features/shared/utils/dateTimeChange";
import { formatSchedule } from "@/features/shared/utils/weekdays";

interface Props {
  enrollment: DateTimeChangeFields;
  className?: string;
}

/** "Was" vs "Now" for a proposed or accepted date/time change. Renders nothing without an old value. */
export default function ScheduleChangeSummary({ enrollment, className = "" }: Props) {
  if (!enrollment.changeOldStartDate) return null;

  const was = `${formatChangeDate(enrollment.changeOldStartDate)} · ${formatSchedule(
    enrollment.changeOldScheduleDays,
    enrollment.changeOldScheduleTime,
  )}`;
  const now = `${formatChangeDate(enrollment.cycleStartDate)} · ${formatSchedule(
    enrollment.scheduleDays,
    enrollment.scheduleTime,
  )}`;

  return (
    <dl className={`grid gap-1 text-xs ${className}`}>
      <div className="flex gap-2">
        <dt className="w-10 shrink-0 font-semibold text-gray-500">Was</dt>
        <dd className="m-0 text-gray-500 line-through decoration-gray-300">{was}</dd>
      </div>
      <div className="flex gap-2">
        <dt className="w-10 shrink-0 font-semibold text-gray-800">Now</dt>
        <dd className="m-0 font-semibold text-gray-800">{now}</dd>
      </div>
    </dl>
  );
}
