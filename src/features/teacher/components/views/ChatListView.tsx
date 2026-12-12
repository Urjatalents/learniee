"use client";

import GroupedChatList from "@/features/chat/components/GroupedChatList";
import { useChatRooms } from "@/features/chat/hooks/useChatRooms";

/** My classes > Chat tab: one conversation per student and course. */
export default function ChatListView() {
  const { rooms, loading, error } = useChatRooms("/api/teacher/chat");

  return (
    <GroupedChatList
      rooms={rooms}
      loading={loading}
      error={error}
      viewer="teacher"
      emptyText="Conversations appear once a parent enrolls in one of your courses."
    />
  );
}
