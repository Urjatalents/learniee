"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

import type { ClassSessionItem } from "@/features/parent/types/myClasses";
import { formatDateTile } from "@/features/shared/utils/classTimeLabels";
import { formatPlatformTime } from "@/lib/platformTime";
import {
  SESSION_STATUS_LABEL,
  SESSION_STATUS_STYLE,
} from "@/features/shared/utils/sessionOutcome";

interface Props {
  sessions: ClassSessionItem[];
}

function classLabel(session: ClassSessionItem) {
  if (session.isMakeup) return "Make-up class";
  if (session.sessionNumber !== null) return `Class ${session.sessionNumber}`;

  return "Class";
}

function HistoryRow({ session }: { session: ClassSessionItem }) {
  const [open, setOpen] = useState(false);
  const start = new Date(session.startsAt);
  const tile = formatDateTile(start);

  return (
    <div className="bg-white border border-violet-100 rounded-xl">
      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        className="w-full flex items-center gap-2.5 px-3 py-2 text-left rounded-xl hover:bg-violet-50/40 transition-colors"
      >
        <span className="w-9 flex-shrink-0 rounded-lg bg-gray-50 border border-gray-100 text-center py-0.5">
          <span className="block text-[9px] font-bold uppercase text-gray-400 leading-tight">
            {tile.month}
          </span>
          <span className="block font-heading text-sm font-bold text-gray-700 leading-tight">
            {tile.day}
          </span>
        </span>

        <span className="min-w-0 flex-1">
          <span className="block text-[13px] font-semibold text-gray-800 truncate">
            {classLabel(session)} · {formatPlatformTime(start)}
          </span>
          <span className="block text-[11px] text-gray-400 truncate">
            {tile.weekday}
            {session.cycleNumber !== null && ` · Cycle ${session.cycleNumber}`}
          </span>
        </span>

        <span className="flex items-center gap-1.5 flex-shrink-0">
          <span
            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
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
              <p className="text-[11px] font-bold text-violet-800 mb-0.5">Your summary</p>
              <p className="text-sm text-gray-700 whitespace-pre-wrap">{session.summary}</p>
            </div>
          ) : (
            <p className="text-xs text-gray-400">No summary was added for this class.</p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * A student's class history, Teacher side — read-only, one compact row per
 * class; tap a row to see the summary (the confirm/report actions on the
 * Parent's equivalent list belong to the Parent).
 */
export default function ClassHistoryList({ sessions }: Props) {
  return (
    <section>
      <h2 className="text-xs font-bold uppercase tracking-wide text-gray-500 mb-3">
        Class history
      </h2>

      {sessions.length === 0 ? (
        <div className="bg-white border-2 border-dashed border-violet-200 rounded-2xl p-6 text-center">
          <p className="text-sm text-gray-500">
            No classes yet — each one shows up here with its result once it&apos;s over.
          </p>
        </div>
      ) : (
        <div className="space-y-1.5">
          {sessions.map((session) => (
            <HistoryRow key={session.id} session={session} />
          ))}
        </div>
      )}
    </section>
  );
}
