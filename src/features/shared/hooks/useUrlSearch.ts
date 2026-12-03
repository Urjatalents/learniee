"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";

/**
 * Search text kept in step with `?q=`, so the top-bar box and the box on the
 * results page always show the same thing. Callers must be inside <Suspense>.
 *
 * `enabled` is false when the current screen does not show results: the text
 * then stays local and the URL is left alone.
 * `onExternalSearch` fires when a new search arrives from somewhere else
 * (e.g. the top bar), so the page can drop filters that would hide matches.
 */
export function useUrlSearch(enabled = true, onExternalSearch?: () => void) {
  const searchParams = useSearchParams();
  const urlQ = enabled ? (searchParams.get("q") ?? "") : "";

  const [query, setQuery] = useState(urlQ);
  const [seenUrlQ, setSeenUrlQ] = useState(urlQ);

  if (urlQ !== seenUrlQ) {
    setSeenUrlQ(urlQ);

    if (urlQ !== query) {
      setQuery(urlQ);
      if (urlQ) onExternalSearch?.();
    }
  }

  function updateQuery(next: string) {
    setQuery(next);

    if (!enabled) return;

    const url = new URL(window.location.href);

    if (next) url.searchParams.set("q", next);
    else url.searchParams.delete("q");

    // Next.js picks this up in useSearchParams without reloading the page.
    window.history.replaceState(null, "", url);
  }

  return [query, updateQuery] as const;
}
