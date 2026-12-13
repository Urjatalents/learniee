"use client";

import MessagesInbox from "@/features/chat/components/MessagesInbox";

/** My Classes > Messages tab: conversations grouped by course, then child. */
export default function ChatListView() {
  return (
    <MessagesInbox
      viewerRole="parent"
      endpoint="/api/parent/chat"
      basePath="/parent/chat"
      emptyMessage="Messages appear here once your child is enrolled."
    />
  );
}
