"use client";

import { useState } from "react";
import Link from "next/link";
import { Clock, RefreshCw, TriangleAlert, Users } from "lucide-react";

import { Modal } from "@/components/ui/modal";

import {
  PD_BTN_DNG,
  PD_BTN_DTXT_SM,
  PD_BTN_PRI,
  PD_BTN_SEC,
  PD_BTN_TXT,
  PD_INPUT,
  PD_LABEL,
} from "@/features/parent/components/courses/pdUi";
import { GROUP_MAX_STUDENTS_LIMIT, GROUP_MIN_STUDENTS } from "@/features/courses/utils/groupClass";
import {
  useGroupContinue,
  type GroupContinuePrompt,
} from "@/features/teacher/hooks/useGroupContinue";
import { formatPlatformTime } from "@/lib/platformTime";

const dayLabel = (key: string) =>
  new Date(key).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function PromptCard({
  prompt,
  onAnswer,
  showGroupLink,
}: {
  prompt: GroupContinuePrompt;
  onAnswer: ReturnType<typeof useGroupContinue>["answer"];
  showGroupLink: boolean;
}) {
  const [size, setSize] = useState(String(prompt.maxStudents ?? prompt.seatsTaken ?? GROUP_MIN_STUDENTS));
  const [confirmClose, setConfirmClose] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: "CONTINUE" | "CLOSE") {
    if (busy) return;

    setBusy(true);
    setError("");

    const message = await onAnswer(prompt.id, action, action === "CONTINUE" ? Number(size) : undefined);

    if (message) {
      setError(message);
      setBusy(false);
    }
    // On success the question is answered and this card disappears on reload.
  }

  const deadline = formatPlatformTime(new Date(prompt.mustAnswerBy), true);
  const sizeId = `group-size-${prompt.id}`;
  const errorText = error && (
    <p role="alert" className="mt-3 text-[13px] font-semibold text-pd-red">
      {error}
    </p>
  );

  return (
    <section
      aria-label={`Continue ${prompt.courseTitle}?`}
      className="overflow-hidden rounded-2xl border border-pd-line bg-white"
    >
      <div className="flex items-start gap-4 p-5">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-pd-b50 text-pd-brand">
          <RefreshCw size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-heading text-lg font-semibold leading-snug text-pd-ink">
            Will &ldquo;{prompt.courseTitle}&rdquo; continue after {dayLabel(prompt.batchEndDate)}?
          </h2>
          <p
            className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[13px] font-semibold ${
              prompt.overdue ? "bg-pd-red-bg text-pd-red" : "bg-pd-gold/20 text-pd-ink"
            }`}
          >
            {prompt.overdue ? <TriangleAlert size={14} /> : <Clock size={14} />}
            {prompt.overdue ? "Answer now to hold your next class" : `Answer by ${deadline}`}
          </p>
          <p className="mt-2 text-sm text-pd-ink2">
            {prompt.overdue
              ? "The 4th-last class of this batch is here. It can't be held until you answer."
              : "The 4th-last class of this batch can't be held until you answer."}
          </p>
          <p className="mt-2 flex items-start gap-1.5 text-[13px] text-pd-ink3">
            <Users size={14} className="mt-0.5 shrink-0" />
            <span>
              {prompt.seatsTaken} student{prompt.seatsTaken === 1 ? " holds" : "s hold"} a seat now. Current
              parents renew first; new students can only take the extra seats.
            </span>
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3 border-t border-pd-line bg-pd-bg px-5 py-4">
        <div>
          <label htmlFor={sizeId} className={PD_LABEL}>
            Max students next cycle
          </label>
          <input
            id={sizeId}
            type="number"
            inputMode="numeric"
            min={Math.max(GROUP_MIN_STUDENTS, prompt.seatsTaken)}
            max={GROUP_MAX_STUDENTS_LIMIT}
            value={size}
            onChange={(e) => setSize(e.target.value)}
            className={`${PD_INPUT} mt-1 block !h-[42px] !w-28`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {showGroupLink && (
            <Link href={`/teacher/group-classes?group=${prompt.courseId}`} className={`${PD_BTN_TXT} h-[42px]`}>
              View group
            </Link>
          )}
          <button
            type="button"
            className={`${PD_BTN_DTXT_SM} !h-[42px]`}
            disabled={busy}
            onClick={() => {
              setError("");
              setConfirmClose(true);
            }}
          >
            Close group
          </button>
          <button type="button" className={PD_BTN_PRI} disabled={busy} onClick={() => run("CONTINUE")}>
            {busy && !confirmClose ? "Saving…" : "Continue group"}
          </button>
        </div>

        {!confirmClose && errorText && <div className="w-full">{errorText}</div>}
      </div>

      {confirmClose && (
        <Modal
          label={`Close ${prompt.courseTitle}?`}
          onClose={() => {
            if (!busy) setConfirmClose(false);
          }}
          panelClassName="max-w-[420px] rounded-2xl bg-white p-6"
        >
          <span className="grid size-12 place-items-center rounded-xl bg-pd-red-bg text-pd-red">
            <TriangleAlert size={22} />
          </span>
          <h3 className="mt-4 font-heading text-lg font-semibold text-pd-ink">
            Close &ldquo;{prompt.courseTitle}&rdquo;?
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-pd-ink2">
            <li>Parents are told the group is closing.</li>
            <li>No one can renew, and new sign-ups stop.</li>
            <li>This can&apos;t be undone.</li>
          </ul>
          {errorText}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button type="button" className={PD_BTN_SEC} disabled={busy} onClick={() => setConfirmClose(false)}>
              Keep group
            </button>
            <button type="button" className={PD_BTN_DNG} disabled={busy} onClick={() => run("CLOSE")}>
              {busy ? "Closing…" : "Yes, close the group"}
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}

/**
 * "Continue this group?" for recurring groups: shown on the Teacher's
 * dashboard and Group classes page (all groups) or one group's page
 * (`courseId`). Renders nothing when no question is due.
 */
export default function GroupContinueBanner({
  courseId,
  showGroupLink = false,
}: {
  courseId?: string;
  /** Adds a "View group" link (used on the dashboard). */
  showGroupLink?: boolean;
}) {
  const { prompts, answer } = useGroupContinue(courseId);

  if (prompts.length === 0) return null;

  return (
    <div className="mt-4 space-y-3">
      {prompts.map((prompt) => (
        <PromptCard key={prompt.id} prompt={prompt} onAnswer={answer} showGroupLink={showGroupLink} />
      ))}
    </div>
  );
}
