"use client";

import { useCallback, useEffect, useState } from "react";

import { useAutoRefresh } from "@/features/shared/hooks/useAutoRefresh";

export interface ParentHomeworkRow {
  id: string;
  enrollmentId: string;
  enrollmentStatus: string;
  title: string;
  dueDate: string | null;
  studentId: string;
  studentName: string;
  courseId: string;
  courseName: string;
  submissionStatus: "SUBMITTED" | "REVIEWED" | null;
}

/** All homework of the parent's children, newest first. */
export function useParentHomeworkOverview() {
  const [homeworks, setHomeworks] = useState<ParentHomeworkRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/parent/homework/overview", { cache: "no-store" });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Failed to load homework.");

      setHomeworks(data.homeworks ?? []);
      setError("");
    } catch (err) {
      console.error("Load parent homework error:", err);
      setError(err instanceof Error ? err.message : "Failed to load homework.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useAutoRefresh(() => load(), { paths: ["/api/parent/homework"] });

  return { homeworks, loading, error };
}
