"use client";

import { useCallback, useEffect, useState } from "react";

import { useAutoRefresh } from "@/features/shared/hooks/useAutoRefresh";
import { isBackgroundRefresh } from "@/lib/refreshBus";
import { uploadFileToS3 } from "@/lib/uploadFileToS3";
import type { Homework } from "@/features/parent/hooks/useHomework";

export interface ParentHomeworkItem extends Homework {
  enrollmentId: string;
  studentId: string;
  studentName: string;
  courseId: string;
  courseTitle: string | null;
  subject: string | null;
}

/** All homework for this parent's students (every course/child) + submit. */
export function useParentHomeworkOverview() {
  const [homeworks, setHomeworks] = useState<ParentHomeworkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      if (!isBackgroundRefresh()) setLoading(true);

      const res = await fetch("/api/parent/homework/overview", { cache: "no-store" });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Failed to load homework.");

      setHomeworks(data.homeworks ?? []);
      setError("");
    } catch (err) {
      console.error("Load parent homework overview error:", err);
      setError(err instanceof Error ? err.message : "Failed to load homework.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useAutoRefresh(() => load(), { paths: ["/api/parent/homework"] });

  /** Uploads the file to S3, then submits (or resubmits) it for this homework. */
  async function submit(homeworkId: string, file: File, note?: string) {
    setError("");
    setSubmittingId(homeworkId);

    try {
      const fileKey = await uploadFileToS3({ file, folder: "homework" });

      const res = await fetch(`/api/parent/homework/${homeworkId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileKey, note }),
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Failed to submit homework.");

      await load();
      return true;
    } catch (err) {
      console.error("Submit homework error:", err);
      setError(err instanceof Error ? err.message : "Failed to submit homework.");
      return false;
    } finally {
      setSubmittingId(null);
    }
  }

  return { homeworks, loading, error, submit, submittingId, reload: load };
}
