"use client";

import { useCallback, useEffect, useState } from "react";

import { useAutoRefresh } from "@/features/shared/hooks/useAutoRefresh";
import { isBackgroundRefresh } from "@/lib/refreshBus";

export interface ParentLeaveItem {
  id: string;
  startDate: string;
  endDate: string;
  reason: string;
  student: { firstName: string; visibleName: string | null };
}

export function useParentLeaves() {
  const [leaves, setLeaves] = useState<ParentLeaveItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    try {
      if (!isBackgroundRefresh()) setLoading(true);

      const res = await fetch("/api/parent/leaves", { cache: "no-store" });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Failed to load leave.");

      setLeaves(data.leaves ?? []);
    } catch (err) {
      console.error(err);
      setError("Unable to load your leave.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useAutoRefresh(() => load(), { paths: ["/api/parent/leaves"] });

  /** Returns what changed, or null when the leave was refused. */
  async function submit(input: {
    studentId: string;
    startDate: string;
    endDate: string;
    reason: string;
  }): Promise<{ moved: number; held: number } | null> {
    setError("");
    setSubmitting(true);

    try {
      const res = await fetch("/api/parent/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await res.json();

      if (!res.ok) throw new Error(data.error || "Failed to save leave.");

      await load();

      return { moved: data.moved, held: data.held };
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : "Failed to save leave.");
      return null;
    } finally {
      setSubmitting(false);
    }
  }

  return { leaves, loading, error, submitting, submit };
}
