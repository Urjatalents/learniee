"use client";

import { useState } from "react";
import Link from "next/link";
import { MessageCircle, Search } from "lucide-react";

import { useChatRooms } from "@/features/chat/hooks/useChatRooms";
import type { ChatRoomSummary } from "@/features/chat/types/chat";
import { displayName } from "@/features/chat/types/chat";
import { buildInbox, totalUnread } from "@/features/chat/utils/inboxGrouping";
import ErrorBanner from "@/features/shared/components/ErrorBanner";

type InboxRole = "parent" | "teacher";

interface MessagesInboxProps {
  viewerRole: InboxRole;
  /** e.g. "/api/parent/chat" */
  endpoint: string;
  /** e.g. "/parent/chat" — a row opens `${basePath}/${roomId}`. */
  basePath: string;
  emptyMessage: string;
}

/** Today: "9:05 AM" · yesterday: "Yesterday" · this year: "23 Oct" · older: "23 Oct 2025". */
function shortWhen(iso: string, now: Date): string {
  const d = new Date(iso);
  const startOfDay = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(d)) / 86_400_000);

  if (days <= 0) {
    return d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  }
  if (days === 1) return "Yesterday";

  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

function UnreadBadge({ count }: { count: number }) {
  if (count <= 0) return null;

  return (
    <span
      aria-label={`${count} unread`}
      className="grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-pd-brand px-1.5 text-[11px] font-semibold leading-none text-white"
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

/**
 * Messages inbox for Parent and Teacher: one list grouped by course,
 * then by student. Newest conversation on top, unread count per row,
 * a search box and an "Unread only" filter.
 */
export default function MessagesInbox({
  viewerRole,
  endpoint,
  basePath,
  emptyMessage,
}: MessagesInboxProps) {
  const { rooms, loading, error } = useChatRooms(endpoint);
  const [query, setQuery] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [now] = useState(() => new Date());

  const unreadTotal = totalUnread(rooms);
  const groups = buildInbox(rooms, { query, unreadOnly });
  const filtering = query.trim() !== "" || unreadOnly;
  const youRole = viewerRole === "parent" ? "PARENT" : "TEACHER";

  const row = (room: ChatRoomSummary) => {
    const unread = room.unreadCount ?? 0;
    const student = displayName(room.student);
    const last = room.lastMessage;

    return (
      <Link
        key={room.id}
        href={`${basePath}/${room.id}`}
        className="flex w-full items-center gap-3.5 border-t border-pd-line px-[18px] py-3.5 text-left transition-colors first:border-t-0 hover:bg-[#faf9fe] focus-visible:bg-[#faf9fe] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-pd-brand"
      >
        <span
          aria-hidden
          className="grid size-11 shrink-0 place-items-center rounded-full bg-[#ebe9f5] text-lg font-semibold text-[#4b4575]"
        >
          {(student || "?")[0]}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-px">
          <span className="flex items-baseline justify-between gap-2">
            <b className="truncate text-[15px] font-semibold text-pd-ink">{student}</b>
            {last && (
              <time
                dateTime={last.createdAt}
                className={`shrink-0 text-xs ${unread > 0 ? "font-semibold text-pd-brand" : "text-pd-ink3"}`}
              >
                {shortWhen(last.createdAt, now)}
              </time>
            )}
          </span>
          {viewerRole === "teacher" && (
            <span className="truncate text-xs text-pd-ink3">Parent: {displayName(room.parent)}</span>
          )}
          <span className="flex items-center justify-between gap-2">
            <span
              className={`truncate text-sm ${unread > 0 ? "font-medium text-pd-ink" : "text-pd-ink2"}`}
            >
              {last ? `${last.senderRole === youRole ? "You: " : ""}${last.body}` : "No messages yet"}
            </span>
            <UnreadBadge count={unread} />
          </span>
        </span>
      </Link>
    );
  };

  return (
    <div>
      <div className="mb-[18px] mt-[22px] flex flex-wrap items-center gap-3">
        <div className="relative min-w-[200px] flex-1">
          <Search
            size={16}
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-pd-ink3"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              viewerRole === "parent"
                ? "Search course, child, teacher or message"
                : "Search course, student, parent or message"
            }
            aria-label="Search messages"
            className="h-10 w-full rounded-full border border-pd-line bg-white pl-9 pr-4 text-sm text-pd-ink placeholder:text-pd-ink3 focus-visible:border-pd-brand focus-visible:outline-2 focus-visible:outline-pd-b100"
          />
        </div>
        <button
          type="button"
          aria-pressed={unreadOnly}
          onClick={() => setUnreadOnly((v) => !v)}
          className={`flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pd-brand ${
            unreadOnly
              ? "border-pd-brand bg-pd-b50 text-pd-brand"
              : "border-pd-line bg-white text-pd-ink2 hover:border-pd-line2"
          }`}
        >
          Unread only
          {unreadTotal > 0 && <UnreadBadge count={unreadTotal} />}
        </button>
      </div>

      {error && <ErrorBanner spacing={false}>{error}</ErrorBanner>}

      {loading ? (
        <div aria-busy="true" aria-label="Loading" className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[72px] animate-pulse rounded-2xl bg-[#eeeaf7]" />
          ))}
        </div>
      ) : rooms.length === 0 ? (
        <div className="rounded-2xl border border-pd-line bg-white px-6 py-10 text-center">
          <MessageCircle size={28} aria-hidden className="mx-auto mb-2 text-pd-ink3" />
          <p className="font-semibold text-pd-ink">No conversations</p>
          <p className="mt-1 text-sm text-pd-ink3">{emptyMessage}</p>
        </div>
      ) : groups.length === 0 ? (
        <div className="rounded-2xl border border-pd-line bg-white px-6 py-10 text-center">
          <p className="font-semibold text-pd-ink">
            {unreadOnly && !query.trim() ? "You're all caught up" : "No matching conversations"}
          </p>
          <p className="mt-1 text-sm text-pd-ink3">
            {unreadOnly && !query.trim() ? "No unread messages." : "Try a different search."}
          </p>
          {filtering && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setUnreadOnly(false);
              }}
              className="mt-3 text-sm font-medium text-pd-brand underline-offset-2 hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        groups.map((group) => {
          const teacherName =
            viewerRole === "parent" ? displayName(group.rooms[0].teacher) : null;

          return (
            <section key={group.courseId} className="mt-6 first:mt-0">
              <h2 className="mb-3 flex items-center gap-2 font-heading text-[19px] font-semibold text-pd-ink">
                <span className="min-w-0 truncate">{group.courseTitle}</span>
                {teacherName && (
                  <span className="shrink-0 text-xs font-medium text-pd-ink3">with {teacherName}</span>
                )}
                <UnreadBadge count={group.unread} />
              </h2>
              <div className="overflow-hidden rounded-2xl border border-pd-line bg-white">
                {group.rooms.map(row)}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}
