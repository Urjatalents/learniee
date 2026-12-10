"use client";

import { useCallback, useEffect, useState } from "react";
import { useAutoRefresh } from "@/features/shared/hooks/useAutoRefresh";
import { isBackgroundRefresh } from "@/lib/refreshBus";

export interface AdminParentStrike {
  id: string;
  parentId: string;
  parentName: string;
  studentName: string;
  courseTitle: string | null;
  missedStartsAt: string;
  recordedAt: string;
  /** Null while the strike counts. */
  waivedAt: string | null;
  waivedByName: string | null;
  waiveReason: string | null;
}

/** Admin's parent-strikes list (Patch 6B) and the waiver action. */
export function useParentStrikes() {
  const [strikes, setStrikes] = useState<AdminParentStrike[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      if (!isBackgroundRefresh()) setLoading(true);

      const res = await fetch("/api/admin/parent-strikes");
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to load parent strikes.");
      }

      setStrikes(data.strikes ?? []);
      setError("");
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : "Unable to load parent strikes.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useAutoRefresh(() => load(), { paths: ["/api/admin/parent-strikes"] });

  async function waive(strikeId: string, reason: string): Promise<{ ok: boolean; error?: string }> {
    try {
      const res = await fetch(`/api/admin/parent-strikes/${strikeId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();

      if (!res.ok) {
        // Already waived by someone else: show the current state.
        if (res.status === 409) await load();

        return { ok: false, error: data.error || "Failed to waive this strike." };
      }

      await load();

      return { ok: true };
    } catch (err) {
      console.error(err);

      return { ok: false, error: "Failed to waive this strike." };
    }
  }

  return { strikes, loading, error, waive, reload: load };
}
