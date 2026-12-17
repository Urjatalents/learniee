"use client";

import Link from "next/link";

import { formatDayMonth } from "@/features/shared/utils/cyclePlan";
import { formatPlatformTime, parseDateKey } from "@/lib/platformTime";

import { Section } from "./HomeBits";
import type { LearnerFilter } from "./homeLogic";
import type { HomeData } from "./homeTypes";

const LINK = "mt-2 mr-4 inline-block text-[13px] font-semibold text-pd-brand hover:underline";

function day(key: string) {
  const date = parseDateKey(key);
  return date ? formatDayMonth(date) : key;
}

const at = (iso: string) => formatPlatformTime(new Date(iso), true);

/** "Your teacher is on leave": who, which class, when, and what changed. */
export default function TeacherLeaveNotices({
  data,
  filter,
}: {
  data: HomeData;
  filter: LearnerFilter;
}) {
  const leaves = data.teacherLeaves.filter((l) => filter === "all" || l.studentId === filter);

  if (leaves.length === 0) return null;

  return (
    <Section id="home-teacher-leave" title="Teacher on leave">
      <div className="flex flex-col gap-3">
        {leaves.map((l) => {
          const kid = data.kids.find((k) => k.id === l.studentId);

          return (
            <div key={l.key} className="rounded-[14px] border border-amber-200 bg-amber-50 p-4">
              <p className="text-sm font-semibold text-pd-ink">
                {l.teacherName} is on leave{" "}
                {l.startDate === l.endDate
                  ? `on ${day(l.startDate)}`
                  : `from ${day(l.startDate)} to ${day(l.endDate)}`}
              </p>
              <p className="text-[13px] text-pd-ink2">
                {kid ? `${kid.first} · ` : ""}
                {l.courseTitle}
              </p>

              {l.moved.length > 0 && (
                <div className="mt-2 text-[13px] text-pd-ink2">
                  <p>Already scheduled at new times, keeping your class days and frequency:</p>
                  <ul className="mt-1 list-disc pl-5">
                    {l.moved.map((m) => (
                      <li key={m.from}>
                        {at(m.from)} → {at(m.to)}
                      </li>
                    ))}
                  </ul>
                  {!l.isGroup && (
                    <p className="mt-1">If a new time doesn’t suit you, you can reschedule it later.</p>
                  )}
                </div>
              )}

              {l.awaiting.length > 0 && (
                <p className="mt-2 text-[13px] text-pd-ink2">
                  {l.awaiting.length} picked-date class{l.awaiting.length === 1 ? " is" : "es are"} waiting
                  for a new date from you.
                </p>
              )}

              {l.excused.length > 0 && (
                <p className="mt-2 text-[13px] text-pd-ink2">
                  Excused (no free slot): {l.excused.map(at).join(", ")}
                </p>
              )}

              {l.moved.length + l.awaiting.length + l.excused.length === 0 && (
                <p className="mt-2 text-[13px] text-pd-ink2">
                  You have no classes scheduled on these dates.
                </p>
              )}

              {l.awaiting.length > 0 && (
                <Link href={`/parent/my-classes/${l.enrollmentId}`} className={LINK}>
                  Pick new dates
                </Link>
              )}
              {l.moved.length > 0 && !l.isGroup && (
                <Link href="/parent/reschedule" className={LINK}>
                  Reschedule
                </Link>
              )}
            </div>
          );
        })}
      </div>
    </Section>
  );
}
