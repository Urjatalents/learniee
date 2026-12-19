"use client";

import type { ReactNode } from "react";
import { CalendarDays, Clock, Hourglass, Layers, Users } from "lucide-react";

import { formatDayMonth } from "@/features/shared/utils/cyclePlan";
import { formatSchedule, formatScheduleTime, WEEKDAY_LABELS } from "@/features/shared/utils/weekdays";
import type { EnrollmentDetails } from "@/features/teacher/server/enrollmentDetails.service";
import { compareDates, parseDateKey, todayInPlatformTz, weekdayOf } from "@/lib/platformTime";

const personName = (p: { firstName: string; lastName: string; visibleName: string | null }) =>
  p.visibleName?.trim() || `${p.firstName} ${p.lastName}`.trim();

function dateParts(key: string) {
  const d = parseDateKey(key);

  return d ? { day: WEEKDAY_LABELS[weekdayOf(d)], dm: formatDayMonth(d), year: d.year } : null;
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-pd-bg px-3.5 py-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-white text-pd-brand">{icon}</span>
      <div className="min-w-0">
        <small className="block text-[11px] font-bold uppercase tracking-[0.04em] text-pd-ink3">{label}</small>
        <b className="block truncate text-sm font-semibold text-pd-ink">{value}</b>
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string | number | null | undefined }) {
  const empty = value === null || value === undefined || value === "";

  return (
    <div className="min-w-0">
      <dt className="text-xs font-semibold text-pd-ink3">{label}</dt>
      <dd className={`m-0 break-words text-[13.5px] ${empty ? "text-pd-ink3" : "font-semibold text-pd-ink"}`}>
        {empty ? "Not provided" : value}
      </dd>
    </div>
  );
}

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-pd-line p-4">
      <h3 className="mb-3 text-xs font-bold uppercase tracking-[0.04em] text-pd-ink3">{title}</h3>
      {children}
    </section>
  );
}

function dayLabel(key: string | null | undefined) {
  const parts = key ? dateParts(key) : null;

  return parts ? `${parts.dm} ${parts.year}` : "-";
}

/** Group class facts the teacher fixed, so a reviewer sees what the parent signed up for. */
function GroupPanel({ group }: { group: NonNullable<EnrollmentDetails["group"]> }) {
  const joining =
    group.joinMode === "ANYTIME"
      ? "Anytime: the parent picks the start date"
      : group.joinMode === "MONTHLY_FIXED"
        ? "Monthly fixed: joins at the start of a monthly batch"
        : "Starts with the group";
  const batch =
    group.mode === "TIME_BOUND"
      ? `Fixed batch: ${dayLabel(group.startDate)} – ${dayLabel(group.endDate)}`
      : "Ongoing (no end date)";
  const kind = group.kind === "RECURRING" ? `Recurring${group.recurrence ? ` (${group.recurrence.toLowerCase()})` : ""}` : "One-time";

  return (
    <Panel title="Group class">
      <dl className="m-0 grid grid-cols-1 gap-x-4 gap-y-3 min-[560px]:grid-cols-2">
        <Fact label="Type" value={kind} />
        <Fact label="Seat limit" value={group.maxStudents ? `${group.maxStudents} students` : null} />
        <Fact label="Batch" value={batch} />
        <Fact label="Joining" value={joining} />
        <Fact
          label="Registration"
          value={group.regStartDate ? `${dayLabel(group.regStartDate)} – ${group.regEndDate ? dayLabel(group.regEndDate) : "open-ended"}` : null}
        />
        <Fact label="Ages" value={group.ageMin != null && group.ageMax != null ? `${group.ageMin}–${group.ageMax} years` : null} />
        <Fact
          label="Class days"
          value={group.days.length ? `${group.days.map((d) => WEEKDAY_LABELS[d]).join(", ")} at ${formatScheduleTime(group.time) ?? group.time}` : null}
        />
        <Fact label="Price" value={Number.isFinite(group.pricePerSession) ? `₹${group.pricePerSession.toLocaleString("en-IN")} per session` : null} />
      </dl>
    </Panel>
  );
}

/**
 * The body of an enrollment-details dialog: plan at a glance, every class date,
 * the child and the enrollment. Shared by the Teacher and Admin dialogs.
 * `extraFacts` adds rows to the Enrollment panel (Admin adds contact details).
 */
export default function EnrollmentDetailsView({
  details,
  extraFacts = [],
}: {
  details: EnrollmentDetails;
  extraFacts?: Array<{ label: string; value: string | null | undefined }>;
}) {
  const today = todayInPlatformTz();
  const time = formatScheduleTime(details.scheduleTime);
  const start = dateParts(details.startDate);
  const childName = personName(details.student);
  const plan = details.isLegacy
    ? `${details.sessionsPerMonth} sessions/month, ${details.noOfMonths} month(s)`
    : details.planType === "WEEKLY"
      ? "Weekly"
      : "Monthly";

  return (
    <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto pr-1">
      <div>
        <h3 className="font-heading text-lg font-semibold leading-tight text-pd-ink">
          {details.course.title ?? "Untitled course"}
        </h3>
        <p className="mt-0.5 text-[13px] text-pd-ink3">
          {[details.course.subject, details.group ? "Group class" : details.course.type, plan].filter(Boolean).join(" · ")}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-2.5 min-[480px]:grid-cols-2">
        <Stat
          icon={<Layers size={18} />}
          label="Classes"
          value={details.classDates.length ? `${details.classDates.length} in this cycle` : "Flexible"}
        />
        <Stat icon={<Clock size={18} />} label="Time" value={time ? `${time} IST` : "Not set"} />
        <Stat icon={<Hourglass size={18} />} label="Length" value={`${details.lengthMinutes} minutes each`} />
        <Stat
          icon={<CalendarDays size={18} />}
          label="Starts"
          value={start ? `${start.day}, ${start.dm} ${start.year}` : details.startDate}
        />
      </div>

      {details.group && <GroupPanel group={details.group} />}

      <Panel title={`Class dates${details.classDates.length ? ` (${details.classDates.length})` : ""}`}>
        {details.classDates.length === 0 ? (
          <p className="text-pd-ink2">
            No fixed class dates. Starts {start ? `${start.day}, ${start.dm} ${start.year}` : details.startDate},{" "}
            {formatSchedule(details.scheduleDays, details.scheduleTime)}.
          </p>
        ) : (
          <ol className="m-0 grid list-none grid-cols-1 gap-2 p-0 min-[480px]:grid-cols-2">
            {details.classDates.map((key, i) => {
              const parts = dateParts(key);
              const date = parseDateKey(key);
              const past = !!date && compareDates(date, today) < 0;

              return (
                <li
                  key={key}
                  className={`flex items-center gap-2.5 rounded-[10px] px-3 py-2 ${past ? "bg-pd-red-bg" : "bg-pd-bg"}`}
                >
                  <span
                    className={`grid size-6 shrink-0 place-items-center rounded-full bg-white text-xs font-bold ${past ? "text-pd-red" : "text-pd-brand"}`}
                  >
                    {i + 1}
                  </span>
                  <span className={`text-[13px] font-semibold ${past ? "text-pd-red" : "text-pd-ink"}`}>
                    {parts ? `${parts.day}, ${parts.dm} ${parts.year}` : key}
                    {past ? " · passed" : ""}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </Panel>

      <div className="grid gap-4 min-[560px]:grid-cols-2">
        <Panel title="Child">
          <div className="mb-3 flex items-center gap-3">
            {details.student.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- short-lived presigned URL
              <img loading="lazy" decoding="async" src={details.student.photoUrl} alt="" className="size-12 rounded-full object-cover" />
            ) : (
              <span className="grid size-12 place-items-center rounded-full bg-pd-b100 font-heading text-lg font-semibold text-pd-brand-d">
                {childName.charAt(0).toUpperCase()}
              </span>
            )}
            <b className="font-heading text-base font-semibold text-pd-ink">{childName}</b>
          </div>
          <dl className="m-0 grid grid-cols-2 gap-x-4 gap-y-3">
            <Fact label="Age" value={details.student.age} />
            <Fact label="Gender" value={details.student.gender} />
            <Fact label="Class / standard" value={details.student.standard} />
            <Fact label="Board" value={details.student.board} />
            <div className="col-span-2">
              <Fact label="School" value={details.student.currentSchoolName} />
            </div>
            <div className="col-span-2">
              <Fact label="Learning difficulties" value={details.student.learningDifficulties} />
            </div>
          </dl>
        </Panel>

        <Panel title="Enrollment">
          <dl className="m-0 grid grid-cols-1 gap-y-3">
            <Fact label="Parent" value={personName(details.parent)} />
            {extraFacts.map((f) => (
              <Fact key={f.label} label={f.label} value={f.value} />
            ))}
            <Fact label="Requested on" value={new Date(details.requestedAt).toLocaleDateString("en-IN")} />
            {details.revisionNote && <Fact label="Teacher's last note" value={details.revisionNote} />}
          </dl>
        </Panel>
      </div>
    </div>
  );
}
