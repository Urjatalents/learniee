"use client";

import { useState } from "react";
import Link from "next/link";
import { MessageCircle } from "lucide-react";

import { displayName, type ChatRoomSummary } from "@/features/chat/types/chat";
import { GridSkeleton, PdEmpty } from "@/features/parent/components/courses/pdUi";
import ErrorBanner from "@/features/shared/components/ErrorBanner";
import {
  FilterSelect,
  GroupBySelect,
  groupItems,
  Pills,
  uniqueOptions,
  type GroupBy,
} from "@/features/shared/components/ListControls";

const STATUS_FILTERS = [
  { value: "", label: "All" },
  { value: "active", label: "Active" },
  { value: "past", label: "Past" },
];

const PAST = new Set(["COMPLETED", "LAPSED", "CANCELLED", "REJECTED"]);

interface Preview {
  body: string;
  senderRole: string;
}

interface Props {
  rooms: ChatRoomSummary[];
  loading: boolean;
  error: string;
  viewer: "parent" | "teacher";
  /** chatRoomId -> last message, when available. */
  previews?: Record<string, Preview>;
  emptyText: string;
}

const activity = (r: ChatRoomSummary) => r.lastMessageAt ?? r.createdAt;
const courseName = (r: ChatRoomSummary) => r.course.courseTitle ?? r.course.subject ?? "Untitled course";
const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "";

/**
 * One entry per student + course: enrolling again adds no new row, the older
 * conversations sit under "Earlier chats". Grouped by student or course.
 */
export default function GroupedChatList({ rooms, loading, error, viewer, previews, emptyText }: Props) {
  const [groupBy, setGroupBy] = useState<GroupBy>("student");
  const [status, setStatus] = useState("");
  const [student, setStudent] = useState("");
  const [course, setCourse] = useState("");

  const threads = groupItems(rooms, (r) => `${r.student.id}|${r.course.id}`)
    .map(({ key, items }) => {
      // Running class first, then the most recently used.
      const sorted = [...items].sort(
        (a, b) =>
          Number(PAST.has(a.enrollment.status)) - Number(PAST.has(b.enrollment.status)) ||
          activity(b).localeCompare(activity(a)),
      );

      return { key, main: sorted[0], earlier: sorted.slice(1) };
    })
    .sort((a, b) => activity(b.main).localeCompare(activity(a.main)));

  const shown = threads.filter(
    ({ main }) =>
      (!student || main.student.id === student) &&
      (!course || main.course.id === course) &&
      (!status || PAST.has(main.enrollment.status) === (status === "past")),
  );
  const groups = groupItems(shown, (t) => (groupBy === "student" ? t.main.student.id : t.main.course.id));
  const href = (r: ChatRoomSummary) => `/${viewer}/chat/${r.id}`;

  return (
    <div className="mt-[22px] max-w-[820px]">
      <div className="mb-3 flex flex-wrap gap-2">
        <GroupBySelect value={groupBy} onChange={setGroupBy} />
        <FilterSelect
          label="Student"
          allLabel="All students"
          value={student}
          onChange={setStudent}
          options={uniqueOptions(rooms, (r) => r.student.id, (r) => displayName(r.student))}
        />
        <FilterSelect
          label="Course"
          allLabel="All courses"
          value={course}
          onChange={setCourse}
          options={uniqueOptions(rooms, (r) => r.course.id, courseName)}
        />
      </div>
      <Pills options={STATUS_FILTERS} value={status} onChange={setStatus} />

      {error && <ErrorBanner spacing={false}>{error}</ErrorBanner>}

      {loading ? (
        <GridSkeleton count={3} height={72} />
      ) : shown.length === 0 ? (
        <div className="mt-4 rounded-2xl border border-pd-line bg-white">
          <PdEmpty
            icon={MessageCircle}
            title="No conversations"
            text={rooms.length === 0 ? emptyText : "Nothing matches these filters."}
          />
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.key} className="mt-5">
            <h2 className="mb-2 font-heading text-[17px] font-semibold text-pd-ink">
              {groupBy === "student" ? displayName(g.items[0].main.student) : courseName(g.items[0].main)}{" "}
              <span className="text-xs font-medium text-pd-ink3">{g.items.length}</span>
            </h2>
            <div className="overflow-hidden rounded-2xl border border-pd-line bg-white">
              {g.items.map(({ key, main, earlier }) => {
                const other = displayName(viewer === "parent" ? main.teacher : main.parent);
                const context = groupBy === "student" ? courseName(main) : displayName(main.student);
                const last = previews?.[main.id];

                return (
                  <div key={key} className="border-t border-pd-line first:border-t-0">
                    <Link href={href(main)} className="flex items-center gap-3.5 px-[18px] py-3.5 hover:bg-[#faf9fe]">
                      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#ebe9f5] text-lg font-semibold text-[#4b4575]">
                        {(other || "?")[0]}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-px">
                        <span className="flex items-baseline justify-between gap-2">
                          <b className="truncate text-[15px] font-semibold">{other}</b>
                          <time className="shrink-0 text-xs text-pd-ink3">{when(main.lastMessageAt)}</time>
                        </span>
                        <span className="truncate text-xs text-pd-ink3">{context}</span>
                        {previews && (
                          <span className="truncate text-sm text-pd-ink2">
                            {last
                              ? `${last.senderRole === viewer.toUpperCase() ? "You: " : ""}${last.body}`
                              : "No messages yet"}
                          </span>
                        )}
                      </span>
                    </Link>

                    {earlier.length > 0 && (
                      <details className="px-[18px] pb-3 text-xs text-pd-ink3">
                        <summary className="cursor-pointer font-semibold">Earlier chats ({earlier.length})</summary>
                        {earlier.map((r) => (
                          <Link key={r.id} href={href(r)} className="mt-1.5 block text-pd-brand">
                            From {when(r.createdAt)}
                          </Link>
                        ))}
                      </details>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
