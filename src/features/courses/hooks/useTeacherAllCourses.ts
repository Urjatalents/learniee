"use client";

import { useCallback, useEffect, useState } from "react";

import type { Course } from "@/features/courses/hooks/useTeacherCourses";
import { useAutoRefresh } from "@/features/shared/hooks/useAutoRefresh";
import { isBackgroundRefresh } from "@/lib/refreshBus";

/** Every approved course on the platform (GET /api/teacher/all-courses). */
export function useTeacherAllCourses() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      if (!isBackgroundRefresh()) setLoading(true);
      setError("");

      const res = await fetch("/api/teacher/all-courses", { cache: "no-store" });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to load courses.");
      }

      setCourses(data.courses ?? []);
    } catch (err) {
      console.error("Load all courses error:", err);
      setError(err instanceof Error ? err.message : "Failed to load courses.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useAutoRefresh(() => load(), { paths: ["/api/teacher/all-courses"] });

  return { courses, loading, error, reload: load };
}
