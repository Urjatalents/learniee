"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Flag, Send, ShieldCheck } from "lucide-react";

import type { ChatMessage, ChatSenderRole } from "@/features/chat/types/chat";

/** Three short chat rules, shown to the Parent and the Teacher (never to Admin's read-only view). */
const CHAT_RULES: Record<ChatSenderRole, [string, string, string]> = {
  PARENT: [
    "Keep messages about your child’s classes and learning.",
    "Don’t share phone numbers, emails or social handles — messages are screened.",
    "Pay only through Learniee, and report anything inappropriate with the flag.",
  ],
  TEACHER: [
    "Keep messages about classes, homework and the student’s progress.",
    "Don’t share phone numbers, emails or social handles — messages are screened.",
    "Never ask for payment outside Learniee; report anything inappropriate.",
  ],
};

function ChatRulesBanner({ role }: { role: ChatSenderRole }) {
  return (
    <div className="flex gap-2 border-b border-violet-100 bg-violet-50 px-4 py-2 text-xs leading-snug text-violet-900">
      <ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden />
      <ul className="m-0 list-none space-y-0.5 p-0" aria-label="Chat rules">
        {CHAT_RULES[role].map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
    </div>
  );
}

function formatTime(value: string) {
  return new Date(value).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

interface ChatWindowProps {
  headerTitle: string;
  headerSubtitle?: string;
  /** Fallback for the back arrow when there is no earlier page. Not needed when `embedded`. */
  backPath?: string;
  messages: ChatMessage[];
  loading: boolean;
  error: string;
  sending: boolean;
  /** The viewer's own sender role, so their messages align right. `null` for Admin — every bubble is "theirs" (someone else's) since Admin only ever views, never sends. */
  viewerSenderRole: ChatSenderRole | null;
  canSend: boolean;
  /** Return false (or resolve false) when the send failed, so the typed text is put back. */
  onSend: (body: string) => Promise<boolean | void> | boolean | void;
  disabledReason?: string;
  /**
   * Draws the chat as a card inside another page (the Parent's My
   * Classes page) instead of a full-screen conversation: no header,
   * no back arrow, a fixed height.
   */
  embedded?: boolean;
  /** Tailwind height classes for the full-page layout (default fits the Parent/Teacher navbar). */
  pageHeightClass?: string;
  /**
   * When given, messages from the other person get a "Report" button
   * that sends them to Admin. Left off for Admin's read-only view.
   */
  onReport?: (messageId: string, reason?: string) => Promise<void>;
  /** Pinned above the messages (e.g. the date/time change banner). */
  banner?: ReactNode;
}

export default function ChatWindow({
  headerTitle,
  headerSubtitle,
  backPath,
  messages,
  loading,
  error,
  sending,
  viewerSenderRole,
  canSend,
  onSend,
  disabledReason,
  embedded = false,
  pageHeightClass,
  onReport,
  banner,
}: ChatWindowProps) {
  const router = useRouter();

  // Go back to the page the user came from (an approval, a class, a student…).
  // Only a chat opened with no earlier page (new tab, direct link) falls back
  // to the conversation list.
  function goBack() {
    if (window.history.length > 1) router.back();
    else if (backPath) router.push(backPath);
  }

  const [draft, setDraft] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  // Report flow: one message at a time has its little form open.
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState("");

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  async function handleSend() {
    const body = draft.trim();
    if (!body || sending) return;

    setDraft("");
    const ok = await onSend(body);

    // A refused or failed send (e.g. a blocked phone number) keeps what was typed.
    if (ok === false) {
      setDraft((current) => current || body);
    }
  }

  function openReport(messageId: string) {
    setReportingId(messageId);
    setReportReason("");
    setReportError("");
  }

  async function submitReport(messageId: string) {
    if (!onReport || reportBusy) return;

    try {
      setReportBusy(true);
      setReportError("");
      await onReport(messageId, reportReason.trim() || undefined);
      setReportingId(null);
    } catch (err) {
      setReportError(err instanceof Error ? err.message : "Failed to report the message.");
    } finally {
      setReportBusy(false);
    }
  }

  // dvh tracks the visible area, so the composer isn't hidden under the mobile URL bar / keyboard (100vh is the tallest viewport).
  return (
    <div
      className={
        embedded
          ? "flex flex-col h-[32rem] max-h-[70dvh] bg-gray-50 border border-violet-100 rounded-2xl overflow-hidden"
          : `flex flex-col bg-gray-50 ${pageHeightClass ?? "h-[calc(100dvh-3.5rem)]"}`
      }
    >
      {!embedded && (
        <div className="bg-white border-b px-4 py-3 flex items-center gap-3">
          {backPath && (
            <button
              type="button"
              onClick={goBack}
              className="w-8 h-8 rounded-full flex items-center justify-center text-gray-500 hover:bg-gray-100"
              aria-label="Go back"
            >
              <ArrowLeft size={18} />
            </button>
          )}
          <div className="min-w-0">
            <p className="font-semibold text-gray-800 truncate">{headerTitle}</p>
            {headerSubtitle && (
              <p className="text-xs text-gray-500 truncate">{headerSubtitle}</p>
            )}
          </div>
        </div>
      )}

      {viewerSenderRole && CHAT_RULES[viewerSenderRole] && <ChatRulesBanner role={viewerSenderRole} />}

      {banner}

      {/* overscroll-contain keeps a fling at the top/bottom of the thread from scrolling the page behind it. */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4 space-y-3">
        {loading && messages.length === 0 ? (
          <p className="text-gray-400 text-sm text-center mt-8">Loading messages…</p>
        ) : messages.length === 0 ? (
          <p className="text-gray-400 text-sm text-center mt-8">
            No messages yet — say hello!
          </p>
        ) : (
          messages.map((message) => {
            const isOwn = viewerSenderRole !== null && message.senderRole === viewerSenderRole;
            // Admin-only: viewerSenderRole is null exactly when this is
            // the Admin's read-only view (see the prop's doc-comment),
            // so this never leaks to the Parent/Teacher who sent or
            // received the message — see chat.service.ts's sendMessage.
            const isAdminView = viewerSenderRole === null;

            return (
              <div
                key={message.id}
                className={`flex ${isOwn ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[75%] rounded-2xl px-4 py-2 text-sm ${
                    message.containsPhoneNumber && isAdminView
                      ? "bg-amber-50 border border-amber-300 text-gray-800 rounded-bl-sm"
                      : isOwn
                        ? "bg-purple-600 text-white rounded-br-sm"
                        : "bg-white border text-gray-800 rounded-bl-sm"
                  }`}
                >
                  {viewerSenderRole === null && (
                    <p className="text-[10px] font-semibold uppercase tracking-wide opacity-60 mb-0.5">
                      {message.senderRole === "PARENT" ? "Parent" : "Teacher"}
                    </p>
                  )}
                  {isAdminView && (message.reportCount ?? 0) > 0 && (
                    <p className="text-[10px] font-semibold text-red-600 mb-1">
                      ⚑ Reported {message.reportCount === 1 ? "once" : `${message.reportCount} times`}
                    </p>
                  )}
                  {message.containsPhoneNumber && isAdminView && (
                    <p className="text-[10px] font-semibold text-amber-700 mb-1">
                      ⚠ Possible phone number — hidden from the other party
                    </p>
                  )}
                  {message.isBroadcast && (
                    <p className="text-[10px] font-semibold uppercase tracking-wide opacity-70 mb-0.5">
                      📢 Announcement to the whole group
                    </p>
                  )}
                  <p className="whitespace-pre-wrap break-words">{message.body}</p>
                  {message.containsPhoneNumber && isAdminView && message.originalBody && (
                    <p className="whitespace-pre-wrap break-words text-xs text-amber-800 mt-1 border-t border-amber-200 pt-1">
                      Original: {message.originalBody}
                    </p>
                  )}
                  <p
                    className={`text-[10px] mt-1 ${
                      isOwn ? "text-white/70" : "text-gray-400"
                    }`}
                  >
                    {formatTime(message.createdAt)}
                  </p>
                  {onReport && !isOwn && !isAdminView && (
                    <div className="mt-1">
                      {message.reportedByMe ? (
                        <p className="text-[11px] text-gray-400">Reported — Admin will review it.</p>
                      ) : reportingId === message.id ? (
                        <div className="space-y-1.5">
                          <input
                            type="text"
                            value={reportReason}
                            onChange={(e) => setReportReason(e.target.value)}
                            maxLength={500}
                            placeholder="What's wrong? (optional)"
                            // Same iOS zoom fix as the composer: 16px on phones, compact on desktop.
                            className="w-full border rounded-lg px-2 py-1 text-base md:text-xs focus:outline-none focus:ring-2 focus:ring-purple-300"
                          />
                          {reportError && <p className="text-[11px] text-red-600">{reportError}</p>}
                          <div className="flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => submitReport(message.id)}
                              disabled={reportBusy}
                              className="text-[11px] font-semibold text-red-600 hover:text-red-700 disabled:opacity-40"
                            >
                              {reportBusy ? "Reporting…" : "Send report"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setReportingId(null)}
                              disabled={reportBusy}
                              className="text-[11px] text-gray-500 hover:text-gray-700"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openReport(message.id)}
                          className="inline-flex items-center gap-1 text-[11px] text-gray-400 hover:text-red-600"
                        >
                          <Flag size={11} />
                          Report
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="bg-red-100 text-red-700 text-sm px-4 py-2">{error}</div>
      )}

      {canSend ? (
        <div className="bg-white border-t px-4 py-3 flex items-center gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="Type a message…"
            // 16px on phones: iOS Safari zooms the page into any input under 16px and doesn't zoom back out.
            className="flex-1 border rounded-full px-4 py-2 text-base md:text-sm focus:outline-none focus:ring-2 focus:ring-purple-300"
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={sending || !draft.trim()}
            className="w-10 h-10 flex-shrink-0 rounded-full bg-purple-600 text-white flex items-center justify-center disabled:opacity-40"
            aria-label="Send message"
          >
            <Send size={16} />
          </button>
        </div>
      ) : (
        disabledReason && (
          <div className="bg-gray-100 text-gray-500 text-sm text-center px-4 py-3">
            {disabledReason}
          </div>
        )
      )}
    </div>
  );
}
