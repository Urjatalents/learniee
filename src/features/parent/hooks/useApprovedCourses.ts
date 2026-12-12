"use client";

import { useEffect, useState } from "react";
import type { ParentCourse } from "@/features/parent/types/course";
import { useAutoRefresh } from "@/features/shared/hooks/useAutoRefresh";
import { isBackgroundRefresh } from "@/lib/refreshBus";

/** Approved courses. Teachers pass their own read-only endpoint. */
export function useApprovedCourses(endpoint = "/api/parent/courses") {
  const [courses, setCourses] = useState<(ParentCourse & { isOwn?: boolean })[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchCourses();
  }, []);

  useAutoRefresh(() => fetchCourses(), { paths: [endpoint] });

  async function fetchCourses() {
    try {
      if (!isBackgroundRefresh()) setLoading(true);

      const res = await fetch(endpoint);

      if (!res.ok) {
        throw new Error("Failed to fetch courses");
      }

      const data = await res.json();
      setCourses(data.courses);
    } catch (err) {
      console.error(err);
      setError("Unable to load courses.");
    } finally {
      setLoading(false);
    }
  }

  return { courses, loading, error };
}
