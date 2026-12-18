"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Download, Paperclip, Pencil, Trash2, UsersRound } from "lucide-react";

import ErrorBanner from "@/features/shared/components/ErrorBanner";
import HomeworkDueBadge, { dueDayEnd } from "@/features/shared/components/HomeworkDueBadge";
import { Tag } from "@/features/parent/components/home/HomeBits";
import {
  PD_BTN_DTXT_SM,
  PD_BTN_PRI,
  PD_BTN_PRI_SM,
  PD_BTN_SEC,
  PD_BTN_SEC_SM,
  PD_INPUT,
  pillFilter,
} from "@/features/parent/components/courses/pdUi";
import { ConfirmDialog, TD_CARD, TD_TEXTAREA } from "@/features/teacher/components/my-classes/TeacherUi";
import {
  useHomeworkDetail,
  type HomeworkAssignment,
  type HomeworkDetailEntry,
} from "@/features/teacher/hooks/useHomeworkDetail";

const BACK_HREF = "/teacher/my-classes?tab=homework";

type Filter = "all" | "remaining" | "toReview" | "reviewed";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "remaining", label: "Not submitted" },
  { key: "toReview", label: "To review" },
  { key: "reviewed", label: "Reviewed" },
];

function filterOf(entry: HomeworkDetailEntry): Exclude<Filter, "all"> {
  if (!entry.submission) return "remaining";

  return entry.submission.status === "REVIEWED" ? "reviewed" : "toReview";
}

const fullDate = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

function Stat({ label, value, tone = "" }: { label: string; value: number; tone?: string }) {
  return (
    <div className="rounded-xl border border-pd-line bg-white px-4 py-3">
      <p className={`font-heading text-2xl font-semibold ${tone || "text-pd-ink"}`}>{value}</p>
      <p className="text-xs text-pd-ink3">{label}</p>
    </div>
  );
}

/** Title, instructions and last date: edit in place. A group's copies all change together. */
function EditAssignmentForm({
  assignment,
  isGroup,
  onSave,
  onCancel,
}: {
  assignment: HomeworkAssignment;
  isGroup: boolean;
  onSave: (input: { title: string; instructions: string; dueDate: string | null }) => Promise<{ ok: boolean; message?: string }>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(assignment.title);
  const [instructions, setInstructions] = useState(assignment.instructions ?? "");
  const [dueDate, setDueDate] = useState(assignment.dueDate ? assignment.dueDate.slice(0, 10) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (title.trim().length < 3) return setError("Add a title (at least 3 letters).");

    setBusy(true);
    setError("");

    const result = await onSave({ title: title.trim(), instructions: instructions.trim(), dueDate: dueDate || null });

    setBusy(false);

    if (result.ok) onCancel();
    else setError(result.message ?? "Failed to save changes.");
  }

  return (
    <div className="space-y-4">
      {isGroup && (
        <p className="text-xs text-pd-ink3">This is a group class: changes reach every student&apos;s copy.</p>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="hw-edit-title" className="text-[13px] font-semibold text-pd-ink2">
          Title
        </label>
        <input id="hw-edit-title" className={PD_INPUT} maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="hw-edit-ins" className="text-[13px] font-semibold text-pd-ink2">
          Instructions (optional)
        </label>
        <textarea
          id="hw-edit-ins"
          className={TD_TEXTAREA}
          maxLength={2000}
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
        />
      </div>

      <div className="flex flex-col gap-1.5 sm:max-w-xs">
        <label htmlFor="hw-edit-due" className="text-[13px] font-semibold text-pd-ink2">
          Last date for submission
        </label>
        <input id="hw-edit-due" type="date" className={PD_INPUT} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        {dueDate && (
          <button type="button" onClick={() => setDueDate("")} className="self-start text-xs font-semibold text-pd-brand hover:underline">
            Remove the last date
          </button>
        )}
      </div>

      {error && (
        <span role="alert" className="block text-xs font-bold text-pd-red">
          {error}
        </span>
      )}

      <div className="flex gap-2">
        <button type="button" className={PD_BTN_PRI} onClick={save} disabled={busy}>
          {busy ? "Saving…" : "Save changes"}
        </button>
        <button type="button" className={PD_BTN_SEC} onClick={onCancel} disabled={busy}>
          Cancel
        </button>
      </div>
    </div>
  );
}

/** One student's row: status, their work, and the (optional) feedback and grade. */
function EntryCard({
  entry,
  dueDate,
  onReview,
}: {
  entry: HomeworkDetailEntry;
  dueDate: string | null;
  onReview: (rowId: string, feedback: string, grade: string) => Promise<{ ok: boolean; message?: string }>;
}) {
  const sub = entry.submission;
  const [feedback, setFeedback] = useState(sub?.feedback ?? "");
  const [grade, setGrade] = useState(sub?.grade ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const overdue = !sub && dueDate !== null && dueDayEnd(dueDate) < Date.now();
  const late = !!sub && dueDate !== null && new Date(sub.submittedAt).getTime() > dueDayEnd(dueDate);

  async function save() {
    setBusy(true);
    setError("");
    setSaved(false);

    const result = await onReview(entry.homeworkId, feedback.trim(), grade.trim());

    setBusy(false);

    if (result.ok) setSaved(true);
    else setError(result.message ?? "Failed to save the review.");
  }

  return (
    <div className="px-[18px] py-4">
      <div className="flex flex-wrap items-center gap-2">
        <b className="text-[15px] font-semibold text-pd-ink">{entry.studentName}</b>

        {!sub && <Tag tone={overdue ? "red" : "gray"}>{overdue ? "Overdue — not submitted" : "Not submitted"}</Tag>}
        {sub?.status === "SUBMITTED" && <Tag tone="amber">To review</Tag>}
        {sub?.status === "REVIEWED" && <Tag tone="green">Reviewed</Tag>}
        {late && <Tag tone="red">Submitted late</Tag>}
        {sub?.grade && <Tag tone="violet">Grade: {sub.grade}</Tag>}
      </div>

      {!sub ? (
        <p className="mt-1 text-xs text-pd-ink3">Nothing handed in yet.</p>
      ) : (
        <div className="mt-2 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-pd-ink3">Submitted {fullDate(sub.submittedAt)}</span>
            <a href={sub.fileUrl} target="_blank" rel="noopener noreferrer" className={PD_BTN_SEC_SM}>
              <Download size={14} />
              Open submitted work
            </a>
          </div>

          {sub.note && <p className="rounded-xl bg-pd-bg px-4 py-2.5 text-sm text-pd-ink2">Note: {sub.note}</p>}

          <div className="grid gap-3 sm:grid-cols-[1fr_180px]">
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`fb-${entry.homeworkId}`} className="text-[13px] font-semibold text-pd-ink2">
                Feedback (optional)
              </label>
              <textarea
                id={`fb-${entry.homeworkId}`}
                className={TD_TEXTAREA}
                maxLength={1000}
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`gr-${entry.homeworkId}`} className="text-[13px] font-semibold text-pd-ink2">
                Grade (optional)
              </label>
              <input
                id={`gr-${entry.homeworkId}`}
                className={PD_INPUT}
                maxLength={20}
                placeholder="e.g. 8/10 or A"
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
              />
            </div>
          </div>

          {error && (
            <span role="alert" className="block text-xs font-bold text-pd-red">
              {error}
            </span>
          )}

          <div className="flex items-center gap-3">
            <button type="button" className={PD_BTN_PRI_SM} onClick={save} disabled={busy}>
              {busy ? "Saving…" : sub.status === "REVIEWED" ? "Update review" : "Mark as reviewed"}
            </button>
            {saved && <span className="text-xs font-semibold text-pd-green">Saved — the parent has been told.</span>}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * One homework, managed on its own page: the assignment (edit title,
 * instructions and last date, or delete it), who has handed in, who is
 * still to submit, and review each submission with optional feedback
 * and an optional grade. A group class shows every student of the group.
 */
export default function TeacherHomeworkDetail({ homeworkId }: { homeworkId: string }) {
  const router = useRouter();
  const { assignment, entries, loading, error, update, review, remove } = useHomeworkDetail(homeworkId);
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const counts = useMemo(() => {
    const result = { all: entries.length, remaining: 0, toReview: 0, reviewed: 0, late: 0 };

    for (const entry of entries) {
      result[filterOf(entry)] += 1;

      if (
        assignment?.dueDate &&
        entry.submission &&
        new Date(entry.submission.submittedAt).getTime() > dueDayEnd(assignment.dueDate)
      ) {
        result.late += 1;
      }
    }

    return result;
  }, [entries, assignment?.dueDate]);

  const shown = filter === "all" ? entries : entries.filter((entry) => filterOf(entry) === filter);

  async function handleDelete() {
    setDeleting(true);
    setDeleteError("");

    const result = await remove();

    setDeleting(false);

    if (result.ok) router.push(BACK_HREF);
    else setDeleteError(result.message ?? "Failed to delete homework.");
  }

  const backLink = (
    <Link href={BACK_HREF} className="mb-4 inline-flex items-center gap-1 text-sm text-pd-ink3 hover:text-pd-ink">
      <ArrowLeft size={14} /> Back to Homework
    </Link>
  );

  if (loading && !assignment) {
    return (
      <div>
        {backLink}
        <div aria-busy="true" aria-label="Loading" className="h-[180px] animate-pulse rounded-2xl bg-[#eeeaf7]" />
      </div>
    );
  }

  if (!assignment) {
    return (
      <div>
        {backLink}
        <ErrorBanner>{error || "We couldn't find this homework."}</ErrorBanner>
      </div>
    );
  }

  return (
    <div>
      {backLink}
      {error && <ErrorBanner>{error}</ErrorBanner>}

      <section className={`${TD_CARD} p-5`}>
        {editing ? (
          <EditAssignmentForm
            assignment={assignment}
            isGroup={assignment.isGroup}
            onSave={(input) => update(input)}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="font-heading text-[24px] font-semibold leading-tight text-pd-ink">{assignment.title}</h1>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-pd-ink3">
                  {assignment.courseTitle}
                  {assignment.isGroup && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-pd-bg px-2 py-0.5 text-[11px] font-semibold text-pd-brand">
                      <UsersRound size={12} /> Group class · {entries.length} student{entries.length === 1 ? "" : "s"}
                    </span>
                  )}
                </p>
              </div>

              <div className="flex gap-2">
                <button type="button" className={PD_BTN_SEC_SM} onClick={() => setEditing(true)}>
                  <Pencil size={14} />
                  Edit
                </button>
                <button type="button" className={PD_BTN_DTXT_SM} onClick={() => setConfirmDelete(true)}>
                  <Trash2 size={14} />
                  Delete
                </button>
              </div>
            </div>

            <div className="mt-3">
              <HomeworkDueBadge dueDate={assignment.dueDate} submitted={counts.remaining === 0 && entries.length > 0} />
            </div>

            {assignment.instructions && (
              <p className="mt-3 whitespace-pre-wrap text-sm text-pd-ink2">{assignment.instructions}</p>
            )}

            {assignment.attachmentUrl && (
              <a
                href={assignment.attachmentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-pd-brand hover:underline"
              >
                <Paperclip size={14} /> Your attachment
              </a>
            )}
          </>
        )}
      </section>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Students" value={counts.all} />
        <Stat label="Not submitted" value={counts.remaining} tone={counts.remaining ? "text-pd-amber" : ""} />
        <Stat label="To review" value={counts.toReview} tone={counts.toReview ? "text-pd-brand" : ""} />
        <Stat label="Reviewed" value={counts.reviewed} tone={counts.reviewed ? "text-pd-green" : ""} />
      </div>
      {counts.late > 0 && (
        <p className="mt-2 text-xs text-pd-ink3">
          {counts.late} submission{counts.late === 1 ? " was" : "s were"} handed in after the last date.
        </p>
      )}

      <div role="tablist" aria-label="Students" className="mb-3.5 mt-5 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            role="tab"
            aria-selected={filter === f.key}
            className={pillFilter(filter === f.key)}
            onClick={() => setFilter(f.key)}
          >
            {f.label} ({counts[f.key]})
          </button>
        ))}
      </div>

      <section className={TD_CARD}>
        {shown.length === 0 ? (
          <p className="px-[18px] py-6 text-center text-sm text-pd-ink3">
            {filter === "all" ? "No students on this homework." : "Nobody in this group."}
          </p>
        ) : (
          shown.map((entry, index) => (
            <div key={entry.homeworkId} className={index > 0 ? "border-t border-pd-line" : ""}>
              <EntryCard
                // A resubmission clears the old review, so start the form fresh for it.
                key={`${entry.homeworkId}-${entry.submission?.submittedAt ?? "none"}`}
                entry={entry}
                dueDate={assignment.dueDate}
                onReview={review}
              />
            </div>
          ))
        )}
      </section>

      {confirmDelete && (
        <ConfirmDialog
          title="Delete this homework?"
          confirmLabel="Delete homework"
          danger
          busy={deleting}
          error={deleteError}
          onConfirm={handleDelete}
          onClose={() => setConfirmDelete(false)}
        >
          {assignment.isGroup
            ? "This removes the homework and every student's submission in the group. It can't be undone."
            : "This removes the homework and the student's submission. It can't be undone."}
        </ConfirmDialog>
      )}
    </div>
  );
}
