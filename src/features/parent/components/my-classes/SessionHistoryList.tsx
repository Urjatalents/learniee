"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, Loader2 } from "lucide-react";

import type { ClassSessionItem } from "@/features/parent/types/myClasses";
import { formatPlatformTime } from "@/lib/platformTime";
import { formatDateTile } from "@/features/shared/utils/classTimeLabels";
import { useSessionFlow, type SessionFlowAction } from "@/features/shared/hooks/useSessionFlow";
import PickNewDate from "@/features/shared/components/session-flow/PickNewDate";
import SessionAfterClass from "@/features/shared/components/session-flow/SessionAfterClass";
import { describeSession } from "@/features/shared/components/session-flow/sessionFlowText";
import {
  SESSION_STATUS_LABEL,
  SESSION_STATUS_STYLE,
} from "@/features/shared/utils/sessionOutcome";

interface Props {
  sessions: ClassSessionItem[];
  /** Called after an "All good" / "Report a problem", so the page refreshes its counts. */
  onChanged: () => void;
}

/**
 * Session history (Part 2C §1): one compact row per class (date, result).
 * Tap a row to see the teacher's summary and details. A class still
 * inside the parent's 48 hours opens by itself with "All good" /
 * "Report a problem" (Part 2A) right there.
 */
export default function SessionHistoryList({ sessions, onChanged }: Props) {
  return (
    <section>
      <h2 className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-3">
        Class history
      </h2>

      {sessions.length === 0 ? (
        <div className="bg-white border-2 border-dashed border-violet-200 rounded-3xl p-6 text-center">
          <p className="text-sm text-gray-500">
            No classes yet — each class shows up here with its result once it is over.
          </p>
        </div>
      ) : (
        <div className="space-y-1.5">
          {sessions.map((session) => (
            <HistoryRow key={session.id} session={session} onChanged={onChanged} />
          ))}
        </div>
      )}
    </section>
  );
}

function classLabel(session: ClassSessionItem) {
  if (session.isMakeup) return "Make-up class";
  if (session.sessionNumber !== null) return `Class ${session.sessionNumber}`;

  return "Class";
}

function HistoryRow({
  session,
  onChanged,
}: {
  session: ClassSessionItem;
  onChanged: () => void;
}) {
  // A class waiting for the parent's answer opens by itself.
  const [open, setOpen] = useState(session.canRespond || session.status === "PENDING_RESCHEDULE");

  const start = new Date(session.startsAt);
  const tile = formatDateTile(start);
  const accent =
    session.status === "COMPLETED"
      ? "border-l-green-400"
      : session.status === "NEEDS_REVIEW" ||
          session.status === "STUDENT_NO_SHOW" ||
          session.status === "PENDING_RESCHEDULE"
        ? "border-l-amber-400"
        : session.status === "EXCUSED"
          ? "border-l-blue-300"
          : "border-l-red-300";

  return (
    <div className={`bg-white border border-violet-100 border-l-4 ${accent} rounded-xl`}>
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        className="w-full flex items-center gap-2.5 px-3 py-2 text-left rounded-xl hover:bg-violet-50/40 transition-colors"
      >
        <span className="w-9 flex-shrink-0 rounded-lg bg-violet-50 border border-violet-100 text-center py-0.5">
          <span className="block text-[9px] font-bold uppercase text-brand leading-tight">
            {tile.month}
          </span>
          <span className="block font-heading text-sm font-bold text-gray-800 leading-tight">
            {tile.day}
          </span>
        </span>

        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-bold text-gray-800 truncate">
            {tile.weekday} · {formatPlatformTime(start)}
          </span>
          <span className="block text-[11px] text-gray-400 truncate">
            {classLabel(session)}
            {session.cycleNumber !== null && ` · Cycle ${session.cycleNumber}`}
          </span>
        </span>

        <span className="flex items-center gap-1.5 flex-shrink-0">
          {session.confirmationPhase === "OPEN" && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
              Please confirm
            </span>
          )}
          {session.confirmationPhase === "REPORTED" && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-600">
              Reported
            </span>
          )}
          <span
            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
              SESSION_STATUS_STYLE[session.status] ?? "bg-gray-100 text-gray-600"
            }`}
          >
            {SESSION_STATUS_LABEL[session.status] ?? session.status}
          </span>
          {open ? (
            <ChevronUp size={15} className="text-gray-400" />
          ) : (
            <ChevronDown size={15} className="text-gray-400" />
          )}
        </span>
      </button>

      {open && (
        <div className="px-3 pb-3">
          {session.summary ? (
            <div className="bg-violet-50/60 border border-violet-100 rounded-lg px-3 py-2">
              <p className="text-[11px] font-bold text-violet-800 mb-0.5">Teacher&apos;s summary</p>
              <p className="text-sm text-gray-700 whitespace-pre-wrap">{session.summary}</p>
            </div>
          ) : (
            session.status === "COMPLETED" && (
              <p className="text-xs text-gray-400">
                The teacher hasn&apos;t added a summary for this class.
              </p>
            )
          )}

          <HistoryDetail sessionId={session.id} onChanged={onChanged} />
        </div>
      )}
    </div>
  );
}

/** Loaded only while a row is open: the class's outcome explained, and the parent's confirmation controls. */
function HistoryDetail({ sessionId, onChanged }: { sessionId: string; onChanged: () => void }) {
  const { state, loading, error, busy, now, act } = useSessionFlow("parent", sessionId);

  async function handleAct(action: SessionFlowAction, body?: Record<string, unknown>) {
    const ok = await act(action, body);

    if (ok) onChanged();

    return ok;
  }

  if (loading) {
    return (
      <div className="mt-3 flex items-center gap-2 text-xs text-gray-400">
        <Loader2 size={13} className="animate-spin" />
        Loading details…
      </div>
    );
  }

  if (!state) {
    return <p className="mt-3 text-xs text-red-600">{error || "Couldn't load this class."}</p>;
  }

  const message = describeSession(state, "PARENT", now);

  return (
    <div className="mt-3 border-t border-violet-100 pt-3">
      <p className="text-sm font-semibold text-gray-800">{message.title}</p>
      <p className="text-xs text-gray-500 mt-0.5">{message.body}</p>

      {state.overlapPercent !== null && (
        <p className="text-xs text-gray-400 mt-1">Time together: {state.overlapPercent}% of the class</p>
      )}

      {state.confirmation?.phase === "NEEDS_REVIEW" && (
        <p className="text-xs text-gray-500 mt-2">An Admin will decide this class&apos;s result.</p>
      )}

      {error && <p className="text-xs text-red-600 mt-2">{error}</p>}

      {state.status === "PENDING_RESCHEDULE" && (
        <PickNewDate state={state} busy={busy} act={handleAct} />
      )}

      <SessionAfterClass role="parent" state={state} busy={busy} act={handleAct} />

      <Link
        href={`/parent/classes/${sessionId}/join`}
        className="inline-block mt-4 text-xs font-bold text-gray-500 hover:text-brand"
      >
        Open the class page
      </Link>
    </div>
  );
}
