"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useAutoRefresh } from "@/features/shared/hooks/useAutoRefresh";
import type { CalendarOccurrence } from "@/features/shared/types/calendar";
import { isBackgroundRefresh } from "@/lib/refreshBus";

/** Classes for several months at once (a week can span two). `months` are "YYYY-MM". */
export function useCalendarMonths(role: "parent" | "teacher", months: string[]) {
  const [occurrences, setOccurrences] = useState<CalendarOccurrence[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const latest = useRef(0);
  const key = months.join(",");

  const load = useCallback(async () => {
    // Only the newest request may write state (fast prev/next clicks).
    const request = ++latest.current;

    try {
      if (!isBackgroundRefresh()) setLoading(true);
      setError("");

      const loaded = await Promise.all(
        key.split(",").map(async (month) => {
          const res = await fetch(`/api/${role}/calendar?month=${encodeURIComponent(month)}`);
          const data = await res.json();
          if (!res.ok) throw new Error(data.error || "Failed to fetch calendar");
          return data.occurrences as CalendarOccurrence[];
        }),
      );

      if (request === latest.current) setOccurrences(loaded.flat());
    } catch (err) {
      console.error(err);
      if (request === latest.current) setError("Unable to load the calendar.");
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [role, key]);

  useEffect(() => {
    load();
  }, [load]);

  useAutoRefresh(() => load(), { paths: [`/api/${role}/calendar`] });

  return { occurrences, loading, error };
}
