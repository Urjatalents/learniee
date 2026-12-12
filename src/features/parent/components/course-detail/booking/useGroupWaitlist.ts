"use client";

import { useCallback, useEffect, useState } from "react";

import { useAutoRefresh } from "@/features/shared/hooks/useAutoRefresh";

export interface WaitlistInfo {
  max: number;
  waiting: number;
  freeSeats: number | null;
  mine: { studentId: string; position: number; expiresAt: string | null }[];
}

/** Waitlist state of one group course, with join / leave. */
export function useGroupWaitlist(courseId: string, enabled: boolean) {
  const [info, setInfo] = useState<WaitlistInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const url = `/api/parent/courses/${courseId}/waitlist`;

  const load = useCallback(async () => {
    if (!enabled) return;

    try {
      const res = await fetch(url, { cache: "no-store" });
      const data = await res.json();

      if (res.ok) setInfo(data);
    } catch (err) {
      console.error("Load waitlist error:", err);
    }
  }, [url, enabled]);

  useEffect(() => {
    load();
  }, [load]);

  useAutoRefresh(() => load(), { paths: [url] });

  async function send(method: "POST" | "DELETE", studentId: string) {
    setBusy(true);
    setError("");

    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ studentId }),
      });
      const data = await res.json();

      if (!res.ok) setError(data.error || "Something went wrong.");

      await load();
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return {
    info,
    busy,
    error,
    join: (studentId: string) => send("POST", studentId),
    leave: (studentId: string) => send("DELETE", studentId),
  };
}
