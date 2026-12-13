import type { ChatRoomSummary } from "@/features/chat/types/chat";
import { displayName } from "@/features/chat/types/chat";

export interface InboxGroup {
  courseId: string;
  courseTitle: string;
  /** Newest activity in the group, ms since epoch (0 = no messages at all). */
  activityAt: number;
  unread: number;
  /** One per student, newest first. */
  rooms: ChatRoomSummary[];
}

/** When the room last had a message (0 when it has none). */
export function roomActivityAt(room: ChatRoomSummary): number {
  const iso = room.lastMessage?.createdAt ?? room.lastMessageAt;

  return iso ? new Date(iso).getTime() : 0;
}

function matches(room: ChatRoomSummary, query: string): boolean {
  if (!query) return true;

  const haystack = [
    room.course.courseTitle,
    room.course.subject,
    displayName(room.student),
    displayName(room.parent),
    displayName(room.teacher),
    room.lastMessage?.body,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

/**
 * Course → student. Newest conversation on top at both levels; a room
 * with no messages yet sorts below every room that has one.
 */
export function buildInbox(
  rooms: ChatRoomSummary[],
  options: { query: string; unreadOnly: boolean },
): InboxGroup[] {
  const byCourse = new Map<string, InboxGroup>();

  for (const room of rooms) {
    if (options.unreadOnly && (room.unreadCount ?? 0) === 0) continue;
    if (!matches(room, options.query.trim())) continue;

    const key = room.course.id;
    let group = byCourse.get(key);

    if (!group) {
      group = {
        courseId: key,
        courseTitle: room.course.courseTitle ?? "Untitled course",
        activityAt: 0,
        unread: 0,
        rooms: [],
      };
      byCourse.set(key, group);
    }

    group.rooms.push(room);
    group.unread += room.unreadCount ?? 0;
    group.activityAt = Math.max(group.activityAt, roomActivityAt(room));
  }

  const byNewest = (a: ChatRoomSummary, b: ChatRoomSummary) =>
    roomActivityAt(b) - roomActivityAt(a) ||
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();

  const groups = Array.from(byCourse.values());

  for (const group of groups) group.rooms.sort(byNewest);

  return groups.sort(
    (a, b) => b.activityAt - a.activityAt || a.courseTitle.localeCompare(b.courseTitle),
  );
}

export function totalUnread(rooms: ChatRoomSummary[]): number {
  return rooms.reduce((sum, room) => sum + (room.unreadCount ?? 0), 0);
}
