"use client";

import { useCallback, useEffect, useState } from "react";

import type { AvailabilitySlot } from "@/features/shared/utils/availability";
import { useAutoRefresh } from "@/features/shared/hooks/useAutoRefresh";
import { isBackgroundRefresh } from "@/lib/refreshBus";

/** A teacher's weekly availability, for the demo / enrollment pickers. */
export function useTeacherAvailabilityForBooking(teacherId: string) {
  const [slots, setSlots] = useState<AvailabilitySlot[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!teacherId) return;

    try {
      if (!isBackgroundRefresh()) setLoading(true);
      const res = await fetch(
        `/api/parent/teachers/${encodeURIComponent(teacherId)}/availability`,
        { cache: "no-store" },
      );
      const data = await res.json();

      if (res.ok) setSlots(data.slots ?? []);
    } catch (err) {
      console.error("Teacher availability load error:", err);
    } finally {
      setLoading(false);
    }
  }, [teacherId]);

  useEffect(() => {
    load();
  }, [load]);

  useAutoRefresh(() => load(), { paths: ["/api/parent/teachers"] });

  return { slots, loading };
}

type FreeDays = Record<string, AvailabilitySlot[]>;

/** Date-by-date free time for one month ("YYYY-MM"): accounts for leave, demos and moved classes. */
export function useTeacherFreeMonth(teacherId: string, month: string) {
  const [data, setData] = useState<{ key: string; days: FreeDays; hasWindows: boolean } | null>(null);
  const [failedKey, setFailedKey] = useState("");
  const key = `${teacherId}|${month}`;

  const load = useCallback(async () => {
    if (!teacherId) return;

    try {
      const res = await fetch(
        `/api/parent/teachers/${encodeURIComponent(teacherId)}/availability?month=${month}`,
        { cache: "no-store" },
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || "Failed to load availability.");

      setData({ key: `${teacherId}|${month}`, days: body.days ?? {}, hasWindows: !!body.hasWindows });
      setFailedKey("");
    } catch (err) {
      console.error("Teacher free-month load error:", err);
      setFailedKey(`${teacherId}|${month}`);
    }
  }, [teacherId, month]);

  useEffect(() => {
    load();
  }, [load]);

  useAutoRefresh(() => load(), { paths: ["/api/parent/teachers"] });

  // Never show another month's (or teacher's) data while the new one loads.
  const current = data && data.key === key ? data : null;
  const failed = failedKey === key;

  return {
    days: current ? current.days : ({} as FreeDays),
    hasWindows: current ? current.hasWindows : true,
    loading: !current && !failed,
    failed: !current && failed,
  };
}
