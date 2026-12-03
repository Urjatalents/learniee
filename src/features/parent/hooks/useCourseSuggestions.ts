"use client";

import { useEffect, useMemo, useState } from "react";

import type { ParentCourse } from "@/features/parent/types/course";
import type { SuggestItem } from "@/features/shared/components/NavbarSearch";
import { matchesSearch } from "@/lib/search";

const MAX_SUGGESTIONS = 6;
const DEBOUNCE_MS = 120;
// Presigned thumbnail links last 15 min; refresh well before they expire.
const CACHE_TTL_MS = 5 * 60 * 1000;

/**
 * Typing never calls the server. The approved-course list is fetched once
 * (first time the search box is focused), shared by every search box on the
 * page, kept for a few minutes, and each keystroke only filters that
 * in-memory list.
 */
let cache: { at: number; courses: ParentCourse[] } | null = null;
let inflight: Promise<ParentCourse[]> | null = null;

async function loadCourses(): Promise<ParentCourse[]> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.courses;

  if (!inflight) {
    inflight = fetch("/api/parent/courses")
      .then(async (res) => {
        if (!res.ok) throw new Error("Failed to load courses");
        const data = await res.json();
        const courses: ParentCourse[] = data.courses ?? [];
        cache = { at: Date.now(), courses };
        return courses;
      })
      .finally(() => {
        inflight = null;
      });
  }

  return inflight;
}

const teacherName = (t: ParentCourse["teacher"]) =>
  t.visibleName || `${t.firstName} ${t.lastName}`.trim() || "Teacher";

/** Course suggestions for the top-bar search box (hook for NavbarSearch's `useSuggestions`). */
export function useCourseSuggestions(query: string, enabled: boolean): SuggestItem[] {
  const [courses, setCourses] = useState<ParentCourse[]>(() => cache?.courses ?? []);
  const [debounced, setDebounced] = useState(query);

  // Load (or reuse) the list only once the user actually engages with the box.
  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    loadCourses()
      .then((list) => {
        if (!cancelled) setCourses(list);
      })
      .catch(() => {
        // Suggestions are a convenience; Enter still opens the full results.
      });

    return () => {
      cancelled = true;
    };
  }, [enabled]);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query]);

  return useMemo(() => {
    const q = debounced.trim();
    if (!q || !enabled) return [];

    const first = q.toLowerCase().split(/\s+/)[0];

    return courses
      .filter((c) =>
        matchesSearch(q, c.courseTitle, c.subject, c.grade, c.board, teacherName(c.teacher)),
      )
      // Titles that start with what was typed come first.
      .sort((a, b) => {
        const as = (a.courseTitle ?? "").toLowerCase().startsWith(first) ? 0 : 1;
        const bs = (b.courseTitle ?? "").toLowerCase().startsWith(first) ? 0 : 1;
        return as - bs;
      })
      .slice(0, MAX_SUGGESTIONS)
      .map((c) => ({
        id: c.id,
        title: c.courseTitle || "Untitled course",
        subtitle: [c.subject, teacherName(c.teacher)].filter(Boolean).join(" · "),
        href: `/parent/courses/${c.id}`,
        imageUrl: c.thumbnailUrl ?? null,
      }));
  }, [courses, debounced, enabled]);
}
