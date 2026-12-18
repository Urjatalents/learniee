"use client";

import { useCallback, useEffect, useState } from "react";

import { useAutoRefresh } from "@/features/shared/hooks/useAutoRefresh";
import { isBackgroundRefresh } from "@/lib/refreshBus";

export interface HomeworkDetailSubmission {
  id: string;
  status: "SUBMITTED" | "REVIEWED";
  note: string | null;
  feedback: string | null;
  grade: string | null;
  submittedAt: string;
  reviewedAt: string | null;
  fileUrl: string;
}

export interface HomeworkDetailEntry {
  /** The Homework row of this student (use it to review). */
  homeworkId: string;
  enrollmentId: string;
  studentId: string;
  studentName: string;
  submission: HomeworkDetailSubmission | null;
}

export interface HomeworkAssignment {
  id: string;
  title: string;
  instructions: string | null;
  attachmentUrl: string | null;
  dueDate: string | null;
  createdAt: string;
  courseId: string | null;
  courseTitle: string;
  isGroup: boolean;
}

export interface UpdateAssignmentInput {
  title?: string;
  instructions?: string;
  /** `YYYY-MM-DD`, or null to remove the last date. */
  dueDate?: string | null;
}

type Result = { ok: boolean; message?: string };

/** One homework assignment for the Teacher: every student's copy, plus edit / review / delete. */
export function useHomeworkDetail(homeworkId: string) {
  const [assignment, setAssignment] = useState<HomeworkAssignment | null>(null);
  const [entries, setEntries] = useState<HomeworkDetailEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      if (!isBackgroundRefresh()) setLoading(true);

      const res = await fetch(`/api/teacher/homework/${homeworkId}`, { cache: "no-store" });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Failed to load homework.");

      setAssignment(data.assignment);
      setEntries(data.entries ?? []);
      setError("");
    } catch (err) {
      console.error("Load homework detail error:", err);
      setError(err instanceof Error ? err.message : "Failed to load homework.");
    } finally {
      setLoading(false);
    }
  }, [homeworkId]);

  useEffect(() => {
    if (homeworkId) load();
  }, [homeworkId, load]);

  useAutoRefresh(() => load(), { paths: ["/api/teacher/homework"], enabled: Boolean(homeworkId) });

  async function send(url: string, method: string, body?: unknown, fallback = "Something went wrong."): Promise<Result> {
    try {
      const res = await fetch(url, {
        method,
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok) return { ok: false, message: data.error || fallback };

      return { ok: true };
    } catch (err) {
      console.error(fallback, err);

      return { ok: false, message: fallback };
    }
  }

  /** Edits title / instructions / last date; a group's copies all change together. */
  async function update(input: UpdateAssignmentInput): Promise<Result> {
    const result = await send(`/api/teacher/homework/${homeworkId}`, "PATCH", input, "Failed to save changes.");

    if (result.ok) await load();

    return result;
  }

  /** Marks one student's submission reviewed, with optional feedback and grade. */
  async function review(rowId: string, feedback: string, grade: string): Promise<Result> {
    const result = await send(
      `/api/teacher/homework/${rowId}/review`,
      "PATCH",
      { feedback, grade },
      "Failed to save the review.",
    );

    if (result.ok) await load();

    return result;
  }

  /** Deletes the assignment (for a group, every student's copy). */
  function remove(): Promise<Result> {
    return send(`/api/teacher/homework/${homeworkId}`, "DELETE", undefined, "Failed to delete homework.");
  }

  return { assignment, entries, loading, error, update, review, remove, reload: load };
}
