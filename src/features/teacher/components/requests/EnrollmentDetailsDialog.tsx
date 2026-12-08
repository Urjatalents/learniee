"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { PD_BTN_PRI, PD_BTN_SEC } from "@/features/parent/components/courses/pdUi";
import PdDialog from "@/features/shared/components/PdDialog";
import { formatDayMonth } from "@/features/shared/utils/cyclePlan";
import { formatSchedule, formatScheduleTime, WEEKDAY_LABELS } from "@/features/shared/utils/weekdays";
import type { getTeacherEnrollmentDetails } from "@/features/teacher/server/enrollmentDetails.service";
import { compareDates, parseDateKey, todayInPlatformTz, weekdayOf } from "@/lib/platformTime";

type Details = NonNullable<Awaited<ReturnType<typeof getTeacherEnrollmentDetails>>>;

const personName = (p: { firstName: string; lastName: string; visibleName: string | null }) =>
  p.visibleName?.trim() || `${p.firstName} ${p.lastName}`.trim();

/** "Mon, 5 Mar 2027" */
function dateLabel(key: string) {
  const d = parseDateKey(key);

  return d ? `${WEEKDAY_LABELS[weekdayOf(d)]}, ${formatDayMonth(d)} ${d.year}` : key;
}

function Row({ label, value }: { label: string; value: string | number | null | undefined }) {
  return (
    <div className="flex justify-between gap-4 border-b border-pd-line py-2 last:border-b-0">
      <dt className="text-pd-ink3">{label}</dt>
      <dd className="m-0 text-right font-semibold text-pd-ink">{value || "Not provided"}</dd>
    </div>
  );
}

/** "View details" on an enrollment request: class dates, child and enrollment info. */
export default function EnrollmentDetailsDialog({
  enrollmentId,
  onClose,
}: {
  enrollmentId: string;
  onClose: () => void;
}) {
  const [details, setDetails] = useState<Details | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const res = await fetch(`/api/teacher/enrollments/${enrollmentId}/details`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await res.json();

        if (!res.ok) throw new Error(data.error || "Failed to load the details.");

        setDetails(data.details);
      } catch (err) {
        if (controller.signal.aborted) return;
        console.error(err);
        setError("We couldn’t load the details. Close this and try again.");
      }
    }

    load();

    return () => controller.abort();
  }, [enrollmentId]);

  const today = todayInPlatformTz();
  const time = formatScheduleTime(details?.scheduleTime);

  return (
    <PdDialog
      title="Enrollment details"
      onClose={onClose}
      footer={
        <>
          {details?.chatRoomId && (
            <Link href={`/teacher/chat/${details.chatRoomId}`} className={PD_BTN_SEC}>
              Chat with parent
            </Link>
          )}
          <button type="button" className={PD_BTN_PRI} onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      {error ? (
        <p role="alert" className="font-semibold text-pd-red">
          {error}
        </p>
      ) : !details ? (
        <p className="text-pd-ink3">Loading…</p>
      ) : (
        <div className="flex max-h-[60vh] flex-col gap-5 overflow-y-auto pr-1">
          <section>
            <h3 className="mb-1 font-heading text-base font-semibold">
              Class dates{details.classDates.length ? ` (${details.classDates.length})` : ""}
            </h3>
            <p className="mb-2 text-[13px] text-pd-ink3">
              {time ? `${time} IST, ` : ""}
              {details.lengthMinutes} minutes each
            </p>
            {details.classDates.length === 0 ? (
              <p className="text-pd-ink2">
                This enrollment has no fixed class dates. Starts {dateLabel(details.startDate)},{" "}
                {formatSchedule(details.scheduleDays, details.scheduleTime)}.
              </p>
            ) : (
              <ol className="m-0 list-none rounded-xl border border-pd-line px-4">
                {details.classDates.map((key, i) => {
                  const date = parseDateKey(key);
                  const past = !!date && compareDates(date, today) < 0;

                  return (
                    <li key={key} className="flex justify-between gap-3 border-b border-pd-line py-2 last:border-b-0">
                      <span className="text-pd-ink3">Class {i + 1}</span>
                      <span className={past ? "font-semibold text-pd-red" : "font-semibold text-pd-ink"}>
                        {dateLabel(key)}
                        {past ? " (passed)" : ""}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          <section>
            <h3 className="mb-1 font-heading text-base font-semibold">Child</h3>
            {details.student.photoUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- short-lived presigned URL
              <img src={details.student.photoUrl} alt="" className="mb-2 size-16 rounded-full object-cover" />
            )}
            <dl className="m-0">
              <Row label="Name" value={personName(details.student)} />
              <Row label="Age" value={details.student.age} />
              <Row label="Gender" value={details.student.gender} />
              <Row label="Class / standard" value={details.student.standard} />
              <Row label="Board" value={details.student.board} />
              <Row label="School" value={details.student.currentSchoolName} />
              <Row label="Learning difficulties" value={details.student.learningDifficulties} />
            </dl>
          </section>

          <section>
            <h3 className="mb-1 font-heading text-base font-semibold">Enrollment</h3>
            <dl className="m-0">
              <Row label="Parent" value={personName(details.parent)} />
              <Row label="Course" value={details.course.title ?? "Untitled course"} />
              <Row label="Subject" value={details.course.subject} />
              <Row label="Type" value={details.course.type} />
              <Row
                label="Plan"
                value={
                  details.isLegacy
                    ? `${details.sessionsPerMonth} sessions/month, ${details.noOfMonths} month(s)`
                    : details.planType === "WEEKLY"
                      ? "Weekly"
                      : "Monthly"
                }
              />
              <Row label="Requested on" value={new Date(details.requestedAt).toLocaleDateString("en-IN")} />
              {details.revisionNote && <Row label="Your last note" value={details.revisionNote} />}
            </dl>
          </section>
        </div>
      )}
    </PdDialog>
  );
}
