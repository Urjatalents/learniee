-- Patch 4A (Messages inbox): per-side read markers on ChatRoom (nullable, additive).
ALTER TABLE "ChatRoom" ADD COLUMN "parentLastReadAt" TIMESTAMP(3);
ALTER TABLE "ChatRoom" ADD COLUMN "teacherLastReadAt" TIMESTAMP(3);

-- Existing history counts as read, so nobody opens the inbox to hundreds of "unread" old messages.
UPDATE "ChatRoom" SET "parentLastReadAt" = NOW(), "teacherLastReadAt" = NOW();
