"use client";

import MessagesInbox from "@/features/chat/components/MessagesInbox";

/** My classes > Chat tab: conversations grouped by course, then student. */
export default function ChatListView() {
  return (
    <MessagesInbox
      viewerRole="teacher"
      endpoint="/api/teacher/chat"
      basePath="/teacher/chat"
      emptyMessage="They'll appear once a parent enrolls in one of your courses."
    />
  );
}
