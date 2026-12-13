export type ChatSenderRole = "PARENT" | "TEACHER";

export interface ChatPartyRef {
  id: string;
  firstName: string;
  lastName: string;
  visibleName: string | null;
}

export interface ChatRoomSummary {
  id: string;
  lastMessageAt: string | null;
  createdAt: string;
  parent: ChatPartyRef;
  teacher: ChatPartyRef;
  student: { id: string; firstName: string; lastName: string; visibleName: string | null };
  course: { id: string; courseTitle: string | null; subject: string | null };
  enrollment: {
    id: string;
    status: string;
    isLegacy: boolean;
    /** Date/time change banner (Dec 2026) — ISO strings once serialized. */
    cycleStartDate?: string;
    scheduleDays?: number[];
    scheduleTime?: string | null;
    sessionsPerMonth?: number;
    revisionNote?: string | null;
    changeDiscussionStartedAt?: string | null;
    changeProposedAt?: string | null;
    changeOldStartDate?: string | null;
    changeOldScheduleDays?: number[] | null;
    changeOldScheduleTime?: string | null;
    changeOldSessionCount?: number | null;
  };
  _count: { messages: number };
  /** Parent/Teacher inbox only: messages from the other side not yet read by the viewer. */
  unreadCount?: number;
  /** Parent/Teacher inbox only: the newest message in the room (body cut to 160 chars). */
  lastMessage?: { body: string; senderRole: ChatSenderRole; createdAt: string } | null;
  /** Admin listing only (06 #31) — undefined on Parent/Teacher rooms. */
  hasFlaggedMessages?: boolean;
  /** Admin listing only — start of the newest (masked) message. */
  lastMessagePreview?: string | null;
}

export interface ChatMessage {
  id: string;
  chatRoomId: string;
  senderRole: ChatSenderRole;
  senderId: string;
  body: string;
  createdAt: string;
  /** True when `body` had a phone number masked out of it (06 #31). */
  containsPhoneNumber: boolean;
  /** Group classes: the Teacher sent this to the whole group as an announcement. */
  isBroadcast?: boolean;
  /**
   * The unmasked text — only ever present on the Admin messages route
   * (`/api/admin/chat/[roomId]/messages`), and only when the message
   * was flagged. Parent/Teacher responses never include this field.
   */
  originalBody?: string | null;
  /** Parent/Teacher responses: whether the viewer already reported this message. */
  reportedByMe?: boolean;
  /** Admin messages route only: how many reports this message has. */
  reportCount?: number;
}

/** Renders a display name consistently across every chat surface. */
export function displayName(party: ChatPartyRef): string {
  return party.visibleName?.trim() || `${party.firstName} ${party.lastName}`.trim();
}
