"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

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

/** One assignment as a compact row; everything else happens on its own page. */
function AssignmentRow({ homework, groupSize }: { homework: Homework; groupSize?: number }) {
  const { progress, submission } = homework;
  const isGroup = Boolean(groupSize) || progress.total > 1;
  const toReview = progress.submitted - progress.reviewed;

  return (
    <div className="bg-white border border-purple-100 rounded-xl p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-[240px]">
          <p className="font-bold text-gray-800 truncate">{homework.title}</p>

          <div className="mt-2 flex flex-wrap items-center gap-2">
            <HomeworkDueBadge dueDate={homework.dueDate} submitted={progress.submitted >= progress.total} />

            {isGroup ? (
              <span className="text-xs font-semibold text-gray-600">
                {progress.submitted} of {progress.total} submitted
                {toReview > 0 ? ` · ${toReview} to review` : ""}
              </span>
            ) : (
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                  !submission
                    ? "bg-gray-100 text-gray-600"
                    : submission.status === "REVIEWED"
                      ? "bg-green-100 text-green-700"
                      : "bg-amber-100 text-amber-700"
                }`}
              >
                {!submission ? "Not submitted" : submission.status === "REVIEWED" ? "Reviewed" : "To review"}
              </span>
            )}
          </div>
        </div>

        <Link
          href={`/teacher/homework/${homework.id}`}
          className="inline-flex items-center gap-1 text-sm font-bold text-white bg-purple-600 hover:bg-purple-700 px-3.5 py-2 rounded-lg"
        >
          Manage
          <ChevronRight size={15} />
        </Link>
      </div>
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
  const { homeworks, loading, error, create } = useTeacherHomework(enrollmentId);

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
          <p className="text-xs text-gray-500">
            Open an assignment to see who has submitted, who is still to submit, change the last date and review work.
          </p>
          {homeworks.map((hw) => (
            <AssignmentRow key={hw.id} homework={hw} groupSize={groupSize} />
          ))}
        </div>
      )}
    </div>
  );
}
