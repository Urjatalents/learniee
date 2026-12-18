"use client";

import { useState } from "react";
import { Paperclip, Trash2 } from "lucide-react";

import { uploadFileToS3 } from "@/lib/uploadFileToS3";
import { useTeacherHomework, type Homework } from "@/features/teacher/hooks/useHomework";
import ErrorBanner from "@/features/shared/components/ErrorBanner";
import FilePickerField from "@/features/shared/components/FilePickerField";
import HomeworkDueBadge from "@/features/shared/components/HomeworkDueBadge";

/** Today as `YYYY-MM-DD` in the browser's timezone, for the date input's `min`. */
function todayInputValue() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${now.getFullYear()}-${month}-${day}`;
}

function SubmissionPanel({
  homework,
  onReview,
}: {
  homework: Homework;
  onReview: (feedback?: string) => void;
}) {
  const [feedback, setFeedback] = useState(homework.submission?.feedback ?? "");
  const submission = homework.submission;

  if (!submission) {
    return <p className="text-xs text-gray-400 mt-3">No submission yet.</p>;
  }

  return (
    <div className="mt-3 bg-gray-50 border border-gray-100 rounded-xl p-3">
      <div className="flex items-center justify-between gap-2">
        <span
          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
            submission.status === "REVIEWED"
              ? "bg-green-100 text-green-700"
              : "bg-amber-100 text-amber-700"
          }`}
        >
          {submission.status === "REVIEWED" ? "Reviewed" : "Submitted"}
        </span>
        <a
          href={submission.fileUrl}
          target="_blank"
          rel="noreferrer"
          className="text-xs font-bold text-purple-700 hover:underline"
        >
          View submission
        </a>
      </div>

      {submission.note && <p className="text-xs text-gray-600 mt-2">Note: {submission.note}</p>}

      <div className="flex gap-2 mt-3">
        <input
          type="text"
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
          placeholder="Feedback (optional)"
          className="flex-1 text-xs border border-gray-200 rounded-lg px-2 py-1.5"
        />
        <button
          type="button"
          onClick={() => onReview(feedback)}
          className="text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 px-3 py-1.5 rounded-lg"
        >
          {submission.status === "REVIEWED" ? "Update feedback" : "Mark reviewed"}
        </button>
      </div>
    </div>
  );
}

function HomeworkCard({
  homework,
  onDelete,
  onReview,
}: {
  homework: Homework;
  onDelete: () => void;
  onReview: (feedback?: string) => void;
}) {
  return (
    <div className="bg-white border border-purple-100 rounded-xl p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-bold text-gray-800">{homework.title}</p>
          {homework.instructions && (
            <p className="text-sm text-gray-500 mt-1 whitespace-pre-wrap">
              {homework.instructions}
            </p>
          )}
          <div className="mt-2">
            <HomeworkDueBadge dueDate={homework.dueDate} submitted={!!homework.submission} />
          </div>
          {homework.attachmentUrl && (
            <a
              href={homework.attachmentUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs text-purple-600 hover:underline mt-2"
            >
              <Paperclip size={12} /> Attachment
            </a>
          )}
        </div>

        <button
          type="button"
          onClick={onDelete}
          className="text-gray-300 hover:text-red-500 flex-shrink-0"
          aria-label="Delete homework"
        >
          <Trash2 size={16} />
        </button>
      </div>

      <SubmissionPanel homework={homework} onReview={onReview} />
    </div>
  );
}

function CreateHomeworkForm({
  onCreate,
  groupSize,
}: {
  /** Group class: the homework goes to this many students at once. */
  groupSize?: number;
  onCreate: (input: {
    title: string;
    instructions?: string;
    attachmentKey?: string;
    dueDate?: string;
  }) => Promise<boolean>;
}) {
  const [title, setTitle] = useState("");
  const [instructions, setInstructions] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;

    setSaving(true);
    try {
      const attachmentKey = file ? await uploadFileToS3({ file, folder: "homework" }) : undefined;

      const ok = await onCreate({
        title,
        instructions: instructions || undefined,
        attachmentKey,
        dueDate: dueDate || undefined,
      });

      if (ok) {
        setTitle("");
        setInstructions("");
        setDueDate("");
        setFile(null);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-purple-100 rounded-xl p-4 space-y-3"
    >
      <p className="font-bold text-gray-800 text-sm">
        {groupSize ? `Assign homework to all ${groupSize} students` : "Assign new homework"}
      </p>
      {groupSize ? (
        <p className="text-xs text-gray-500 -mt-1">
          Everyone in the group gets this homework. Each student submits their own work.
        </p>
      ) : null}
      <input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Title"
        className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2"
        required
      />
      <textarea
        value={instructions}
        onChange={(e) => setInstructions(e.target.value)}
        placeholder="Instructions (optional)"
        rows={3}
        className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2"
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="hw-last-date" className="block text-xs font-bold text-gray-700 mb-1">
            Last date for submission
          </label>
          <input
            id="hw-last-date"
            type="date"
            value={dueDate}
            min={todayInputValue()}
            onChange={(e) => setDueDate(e.target.value)}
            className="w-full text-sm border border-gray-200 rounded-lg px-3 py-2"
          />
        </div>
        <div>
          <p className="block text-xs font-bold text-gray-700 mb-1">Attachment (optional)</p>
          <FilePickerField file={file} onChange={setFile} label="Choose file" tone="purple" />
        </div>
      </div>
      <button
        type="submit"
        disabled={saving || !title.trim()}
        className="text-sm font-bold text-white bg-purple-600 hover:bg-purple-700 disabled:opacity-50 px-4 py-2 rounded-lg"
      >
        {saving ? "Assigning…" : groupSize ? "Assign to all students" : "Assign homework"}
      </button>
    </form>
  );
}

export default function TeacherHomeworkPanel({
  enrollmentId,
  groupSize,
}: {
  enrollmentId: string;
  /** Group class: shows "assign to all students" wording (the server already fans it out). */
  groupSize?: number;
}) {
  const { homeworks, loading, error, create, remove, review } = useTeacherHomework(enrollmentId);

  return (
    <div className="space-y-4">
      {error && <ErrorBanner size="compact" spacing={false}>{error}</ErrorBanner>}

      <CreateHomeworkForm onCreate={create} groupSize={groupSize} />

      {loading ? (
        <p className="text-gray-500 text-sm">Loading homework…</p>
      ) : homeworks.length === 0 ? (
        <p className="text-gray-400 text-sm">Nothing assigned yet.</p>
      ) : (
        <div className="space-y-3">
          {homeworks.map((hw) => (
            <HomeworkCard
              key={hw.id}
              homework={hw}
              onDelete={() => remove(hw.id)}
              onReview={(feedback) => review(hw.id, feedback)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
