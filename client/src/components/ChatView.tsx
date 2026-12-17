import { useEffect, useState } from "react";
import { useChat } from "../hooks/useChat";
import { useCountdown } from "../hooks/useCountdown";
import type { RoomInfo } from "../lib/api";
import { clearSession, type StoredSession } from "../lib/session";
import { ChatHeader } from "./ChatHeader";
import { ClosedScreen } from "./ClosedScreen";
import { Composer } from "./Composer";
import { MessageList } from "./MessageList";
import { ShareDialog } from "./ShareDialog";

export const ChatView = ({ roomInfo, session, onLostAccess }: { roomInfo: RoomInfo; session: StoredSession; onLostAccess: () => void }) => {
  const chat = useChat(roomInfo.id, session);
  const [shareOpen, setShareOpen] = useState(false);
  const room = chat.room ?? roomInfo;
  const remaining = useCountdown(room.expiresAt);

  // the session no longer works (for example the host removed this person)
  useEffect(() => {
    if (chat.status === "unauthorized") {
      clearSession(roomInfo.id);
      onLostAccess();
    }
  }, [chat.status, roomInfo.id, onLostAccess]);

  const closed = chat.status === "closed" || remaining <= 0;
  if (closed) return <ClosedScreen title="This room has ended" text="The time is up, so the room and its messages were deleted." />;

  return (
    <div className="flex h-dvh flex-col">
      <ChatHeader name={room.name} expiresAt={room.expiresAt} memberCount={room.memberCount} maxMembers={room.maxMembers} status={chat.status} onShare={() => setShareOpen(true)} />
      <MessageList items={chat.items} myUserId={session.userId} onRetry={chat.retry} />
      <Composer onSend={chat.send} disabled={chat.status === "unauthorized"} />
      <ShareDialog roomId={room.id} roomName={room.name} open={shareOpen} onClose={() => setShareOpen(false)} />
    </div>
  );
};
