import { useEffect, useState } from "react";
import { useChat } from "../hooks/useChat";
import { useCountdown } from "../hooks/useCountdown";
import type { RoomInfo } from "../lib/api";
import type { ChatMessage } from "../lib/messages";
import { clearSession, type StoredSession } from "../lib/session";
import { ChatHeader } from "./ChatHeader";
import { ClosedScreen } from "./ClosedScreen";
import { Composer } from "./Composer";
import { RecapDialog } from "./RecapDialog";
import { MembersDialog } from "./MembersDialog";
import { MessageList } from "./MessageList";
import { ShareDialog } from "./ShareDialog";

export const ChatView = ({ roomInfo, session, onLostAccess }: { roomInfo: RoomInfo; session: StoredSession; onLostAccess: () => void }) => {
  const chat = useChat(roomInfo.id, session);
  const [shareOpen, setShareOpen] = useState(false);
  const [peopleOpen, setPeopleOpen] = useState(false);
  const [recapOpen, setRecapOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [editing, setEditing] = useState<ChatMessage | null>(null);
  const room = chat.room ?? roomInfo;
  const remaining = useCountdown(room.expiresAt);
  const isHost = session.role === "creator";

  // the session no longer works (for example the host removed this person)
  useEffect(() => {
    if (chat.status === "unauthorized") {
      clearSession(roomInfo.id);
      onLostAccess();
    }
  }, [chat.status, roomInfo.id, onLostAccess]);

  const showNotice = (text: string) => {
    setNotice(text);
    setTimeout(() => setNotice(null), 4000);
  };

  const addTime = async () => {
    try {
      await chat.extend(15);
      setNotice(null);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : "Couldn't add time");
    }
  };

  // runs a socket action and shows the server's reason if it was refused
  const attempt = async (action: Promise<{ ok: boolean; message?: string }>) => {
    const result = await action;
    if (!result.ok) showNotice(result.message ?? "That didn't work");
  };

  const send = async (text: string) => {
    if (editing) {
      const target = editing;
      setEditing(null);
      if (text.trim() !== target.text) await attempt(chat.edit(target.id, text));
      return;
    }
    chat.send(text, replyTo ?? undefined);
    setReplyTo(null);
  };

  if (chat.status === "removed") return <ClosedScreen title="You were removed" text="The host removed you from this room." />;

  const closed = chat.status === "closed" || remaining <= 0;
  if (closed) return <ClosedScreen title="This room has ended" text="The time is up, so the room and its messages were deleted." />;

  const typingNames = Object.entries(chat.typing).filter(([id]) => id !== session.userId).map(([, name]) => name);

  return (
    <div className="flex h-dvh flex-col">
      <ChatHeader
        name={room.name}
        expiresAt={room.expiresAt}
        memberCount={room.memberCount}
        onlineCount={chat.online.length}
        maxMembers={room.maxMembers}
        status={chat.status}
        onShare={() => setShareOpen(true)}
        onShowPeople={() => setPeopleOpen(true)}
        onRecap={() => setRecapOpen(true)}
        onExtend={isHost ? addTime : undefined}
      />
      {notice && <p role="alert" className="bg-red-50 px-4 py-2 text-center text-sm text-red-700 dark:bg-red-950 dark:text-red-300">{notice}</p>}
      <MessageList
        items={chat.items}
        myUserId={session.userId}
        isHost={isHost}
        onRetry={chat.retry}
        onReply={(m) => { setEditing(null); setReplyTo(m); }}
        onEdit={(m) => { setReplyTo(null); setEditing(m); }}
        onDelete={(m) => void attempt(chat.remove(m.id))}
        onReact={(m, emoji) => void attempt(chat.react(m.id, emoji))}
      />
      <Composer
        onSend={send}
        onTyping={chat.notifyTyping}
        disabled={chat.status === "unauthorized"}
        replyTo={replyTo}
        editing={editing}
        onCancel={() => { setReplyTo(null); setEditing(null); }}
        typingNames={typingNames}
      />
      <ShareDialog roomId={room.id} roomName={room.name} open={shareOpen} onClose={() => setShareOpen(false)} />
      <RecapDialog
        open={recapOpen}
        onClose={() => setRecapOpen(false)}
        roomId={room.id}
        token={session.token}
        summaryEnabled={Boolean(room.summaryEnabled)}
        summary={chat.summary}
        state={chat.summaryState}
        error={chat.summaryError}
        onSummarize={chat.summarize}
        onOpen={chat.loadSummary}
      />
      <MembersDialog open={peopleOpen} onClose={() => setPeopleOpen(false)} members={chat.members} online={chat.online} myUserId={session.userId}
        host={isHost ? { locked: room.locked, onKick: (id) => void attempt(chat.kick(id)), onToggleLock: () => void attempt(chat.setLocked(!room.locked)) } : undefined} />
    </div>
  );
};
