"use client";

import { Tag } from "@/features/parent/components/home/HomeBits";
import type { GroupHeadline, TeacherGroupStatus } from "@/features/courses/utils/groupStatus";
import { TD_CARD } from "./TeacherUi";

const dayLabel = (key: string | null) =>
  key
    ? new Date(`${key}T00:00:00Z`).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : "";

const HEADLINES: Record<GroupHeadline, { tone: "green" | "amber" | "red" | "gray"; label: string }> = {
  NOT_APPROVED: { tone: "amber", label: "Waiting for course approval" },
  CLOSING: { tone: "red", label: "Group closing" },
  REGISTRATION_NOT_OPEN: { tone: "amber", label: "Registration not open yet" },
  REGISTRATION_ONGOING: { tone: "green", label: "Registration ongoing" },
  REGISTRATION_CLOSED: { tone: "gray", label: "Registration closed" },
};

function headlineNote(status: TeacherGroupStatus): string {
  const { registration } = status;

  switch (status.headline) {
    case "NOT_APPROVED":
      return "Parents can't see or join this group until the course is approved.";
    case "CLOSING":
      return "You chose to close this group: no new students and no renewals.";
    case "REGISTRATION_NOT_OPEN":
      return registration.opensOn ? `Registration opens on ${dayLabel(registration.opensOn)}.` : "";
    case "REGISTRATION_CLOSED":
      return registration.closesOn
        ? `Registration closed on ${dayLabel(registration.closesOn)}. New students can't join${
            status.run.recurring ? " unless you continue the group" : ""
          }.`
        : "New students can't join.";
    default:
      return registration.closesOn
        ? `Parents can join until ${dayLabel(registration.closesOn)}.`
        : "Parents can join any time (no closing date).";
  }
}

const RUN_LABEL = {
  NOT_STARTED: { tone: "gray", label: "Classes not started" },
  RUNNING: { tone: "green", label: "Classes running" },
  ENDED: { tone: "gray", label: "Classes ended" },
} as const;

const CONTINUE_LABEL = {
  PENDING: { tone: "amber", label: "Waiting for your Continue / Close answer" },
  CONTINUING: { tone: "green", label: "You chose to continue" },
  CLOSING: { tone: "red", label: "You chose to close" },
} as const;

/** "Where does my group stand?": registration, seats, waitlist, classes and the continue answer. */
export default function GroupStatusCard({ status }: { status: TeacherGroupStatus | null }) {
  if (!status) return null;

  const head = HEADLINES[status.headline];
  const run = RUN_LABEL[status.run.state];
  const { seats, waitlist } = status;
  const seatsText =
    seats.max === null
      ? `${seats.taken} students`
      : `${seats.taken} of ${seats.max} seats filled${seats.held > 0 ? ` (+${seats.held} held for the waitlist)` : ""}`;

  return (
    <section aria-label="Group status" className={`${TD_CARD} mt-4 p-4 sm:p-5`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-heading text-[15px] font-semibold text-pd-ink">Group status</h3>
        <Tag tone={head.tone}>{head.label}</Tag>
        {seats.full && <Tag tone="amber">Full</Tag>}
        <Tag tone={run.tone}>{run.label}</Tag>
        {status.continuation && (
          <Tag tone={CONTINUE_LABEL[status.continuation].tone}>{CONTINUE_LABEL[status.continuation].label}</Tag>
        )}
      </div>

      {headlineNote(status) && <p className="mt-2 text-sm text-pd-ink2">{headlineNote(status)}</p>}

      <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs font-semibold text-pd-ink3">Seats</dt>
          <dd className="font-semibold text-pd-ink">{seatsText}</dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-pd-ink3">Waitlist</dt>
          <dd className="font-semibold text-pd-ink">
            {waitlist.limit === null
              ? "Not used"
              : `${waitlist.queued} of ${waitlist.limit} places · ${waitlist.open ? "open" : "closed"}`}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold text-pd-ink3">Classes</dt>
          <dd className="font-semibold text-pd-ink">
            {status.run.startDate
              ? `${dayLabel(status.run.startDate)}${status.run.endDate ? ` – ${dayLabel(status.run.endDate)}` : " onwards"}`
              : status.run.recurring
                ? "Ongoing, in batches"
                : "Ongoing"}
          </dd>
        </div>
      </dl>
    </section>
  );
}
