"use client";

import { useCallback, useEffect, useState } from "react";

import { useAutoRefresh } from "@/features/shared/hooks/useAutoRefresh";
import { isBackgroundRefresh } from "@/lib/refreshBus";

export interface MyWaitlistEntry {
  studentId: string;
  status: "WAITING" | "OFFERED";
  /** 1 = first in line. */
  position: number;
  /** ISO time; only for OFFERED. */
  offerExpiresAt: string | null;
}

interface WaitlistResponse {
  limit: number | null;
  seatsTaken: number;
  count: number;
  offered: number;
  /** False once registration has ended, until the teacher continues the group. */
  open: boolean;
  /** Open only because the teacher continued the group after registration ended. */
  reopened: boolean;
  mine: MyWaitlistEntry[];
}

/**
 * Live waitlist state of one group course for this Parent (queue size, the
 * Teacher's limit, seats held for offers, and their own children's place),
 * plus join / leave. Reads `/api/parent/courses/<id>/waitlist`.
 */
export function useGroupWaitlist(courseId: string) {
  const [data, setData] = useState<WaitlistResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/parent/courses/${courseId}/waitlist`, { cache: "no-store" });
      const json = await res.json();

      if (!res.ok) throw new Error(json.error || "Failed to load the waitlist.");

      setData({
        limit: json.limit ?? null,
        seatsTaken: json.seatsTaken ?? 0,
        count: json.count ?? 0,
        offered: json.offered ?? 0,
        open: json.open ?? true,
        reopened: json.reopened ?? false,
        mine: json.mine ?? [],
      });
    } catch (err) {
      // The static course data still shows; only the live waitlist is missing.
      if (!isBackgroundRefresh()) console.error("Load waitlist error:", err);
    }
  }, [courseId]);

  useEffect(() => {
    load();
  }, [load]);

  useAutoRefresh(() => load(), { paths: ["/api/parent/courses"], intervalMs: 60_000 });

  async function change(method: "POST" | "DELETE", studentId: string) {
    try {
      setBusy(true);
      setError("");

      const res = await fetch(
        method === "DELETE"
          ? `/api/parent/courses/${courseId}/waitlist?studentId=${encodeURIComponent(studentId)}`
          : `/api/parent/courses/${courseId}/waitlist`,
        {
          method,
          ...(method === "POST"
            ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ studentId }) }
            : {}),
        },
      );
      const json = await res.json();

      if (!res.ok) throw new Error(json.error || "Something went wrong. Please try again.");

      await load();

      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      await load();

      return false;
    } finally {
      setBusy(false);
    }
  }

  return {
    loaded: data !== null,
    limit: data?.limit ?? null,
    seatsTaken: data?.seatsTaken ?? 0,
    count: data?.count ?? 0,
    offered: data?.offered ?? 0,
    open: data?.open ?? true,
    reopened: data?.reopened ?? false,
    mine: data?.mine ?? [],
    busy,
    error,
    join: (studentId: string) => change("POST", studentId),
    leave: (studentId: string) => change("DELETE", studentId),
  };
}
