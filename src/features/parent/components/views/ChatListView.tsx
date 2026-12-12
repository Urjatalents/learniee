"use client";

import GroupedChatList from "@/features/chat/components/GroupedChatList";
import { useChatRooms } from "@/features/chat/hooks/useChatRooms";
import { useChatPreviews } from "@/features/parent/hooks/useClassListExtras";

/** My Classes > Messages tab: one conversation per child and course. */
export default function ChatListView() {
  const { rooms, loading, error } = useChatRooms("/api/parent/chat");
  const previews = useChatPreviews();

  return (
    <GroupedChatList
      rooms={rooms}
      loading={loading}
      error={error}
      viewer="parent"
      previews={previews}
      emptyText="Messages appear here once your child is enrolled."
    />
  );
}
