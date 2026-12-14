"use client";

import { useCallback, useState } from "react";

/**
 * "Show more" paging for a list that is already in memory (the filters and
 * search on those screens run in the browser). Only the visible slice is
 * rendered, so cards, images and hover videos below the fold are not created
 * until asked for. `resetKey` (e.g. the search text + filters) sends the list
 * back to the first page when it changes.
 */
export function usePagedList<T>(items: T[], pageSize = 12, resetKey = "") {
  const [state, setState] = useState({ key: resetKey, count: pageSize });
  const count = state.key === resetKey ? state.count : pageSize;

  const showMore = useCallback(
    () =>
      setState((prev) => ({
        key: resetKey,
        count: (prev.key === resetKey ? prev.count : pageSize) + pageSize,
      })),
    [resetKey, pageSize],
  );

  return {
    visible: items.slice(0, count),
    hasMore: items.length > count,
    remaining: Math.max(0, items.length - count),
    showMore,
  };
}
