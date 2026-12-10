"use client";

import { useEffect, useState } from "react";

/** "17:30" -> "5:30 PM". */
export function formatClockTime(time: string): string {
  const [h, m] = time.split(":").map(Number);
  const hour = h % 12 === 0 ? 12 : h % 12;

  return `${hour}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/**
 * The start times a class can be moved to on one date — only time the teacher
 * is free for the whole class (Patch 5). `hasWindows` false means the teacher
 * has not set their weekly availability yet, so the screen may fall back to a
 * free time input (the server still checks for clashes).
 */
export function useRescheduleFreeTimes(
  role: "parent" | "teacher",
  sessionId: string,
  date: string,
) {
  const [times, setTimes] = useState<string[]>([]);
  const [hasWindows, setHasWindows] = useState(true);
  // Patch 6A: the last allowed day (day 45), once known, and the message for a later date.
  const [lastDate, setLastDate] = useState<string | null>(null);
  const [limitMessage, setLimitMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!sessionId || !date) {
      setTimes([]);
      setError("");
      setLimitMessage("");
      return;
    }

    let cancelled = false;

    setLoading(true);
    setError("");

    fetch(
      `/api/${role}/class-sessions/${encodeURIComponent(sessionId)}/reschedule-options?date=${encodeURIComponent(date)}`,
      { cache: "no-store" },
    )
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));

        if (cancelled) return;

        if (!res.ok) {
          setTimes([]);
          setError(data.error || "Couldn't load the free times.");
          return;
        }

        setTimes(Array.isArray(data.times) ? data.times : []);
        setHasWindows(data.hasWindows !== false);
        setLastDate(typeof data.lastDate === "string" ? data.lastDate : null);
        setLimitMessage(data.beyondLimit && typeof data.limitMessage === "string" ? data.limitMessage : "");
      })
      .catch(() => {
        if (!cancelled) {
          setTimes([]);
          setError("Couldn't load the free times.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [role, sessionId, date]);

  return { times, hasWindows, loading, error, lastDate, limitMessage };
}
