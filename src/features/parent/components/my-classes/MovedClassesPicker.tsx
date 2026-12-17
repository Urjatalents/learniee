"use client";

import { useCallback, useEffect, useState } from "react";

import type { MovedClassesData } from "@/features/parent/types/movedClasses";
import CustomDatePicker from "@/features/shared/components/CustomDatePicker";
import { formatClockTime } from "@/features/shared/hooks/useRescheduleFreeTimes";
import { formatPlatformTime } from "@/lib/platformTime";

const INPUT = "text-sm border border-gray-200 rounded-xl px-3 py-2 bg-white";

/**
 * Classes held for a leave, moved in one go: the same calendar as enrollment,
 * then a teacher-free time for each picked date.
 */
export default function MovedClassesPicker({
  enrollmentId,
  onChanged,
}: {
  enrollmentId: string;
  onChanged: () => void;
}) {
  const [data, setData] = useState<MovedClassesData | null>(null);
  const [dates, setDates] = useState<string[]>([]);
  const [times, setTimes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/parent/my-classes/${encodeURIComponent(enrollmentId)}/moved-classes`,
        { cache: "no-store" },
      );
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error || "Couldn't load the moved classes.");
      setData(body.moved);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load the moved classes.");
    }
  }, [enrollmentId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!data) return error ? <p className="text-xs text-red-600">{error}</p> : null;
  if (data.classes.length === 0) return null;

  const total = data.classes.length;
  const picked = [...dates].sort();
  const ready = picked.length > 0 && picked.every((d) => times[d]);

  function toggle(key: string) {
    setError("");
    setDates((current) =>
      current.includes(key)
        ? current.filter((d) => d !== key)
        : current.length < total
          ? [...current, key]
          : current,
    );
  }

  function blocked(key: string) {
    if (!data) return true;
    if (dates.length >= total || data.takenDates.includes(key)) return true;
    return data.hasWindows && !data.days[key]?.length;
  }

  async function confirm() {
    if (!data) return;
    setBusy(true);
    setError("");

    // Earliest picked date goes to the earliest held class.
    try {
      for (const [i, date] of picked.entries()) {
        const res = await fetch(
          `/api/parent/class-sessions/${encodeURIComponent(data.classes[i].sessionId)}/new-date`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ date, time: times[date] }),
          },
        );
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(`${date}: ${body.error || "Couldn't save this date."}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save the new dates.");
    } finally {
      setDates([]);
      setTimes({});
      await load();
      onChanged();
      setBusy(false);
    }
  }

  return (
    <section className="bg-white border border-amber-200 rounded-2xl p-5">
      <h3 className="text-sm font-bold text-gray-800">
        Pick new dates for {total} moved class{total === 1 ? "" : "es"}
      </h3>
      <p className="text-xs text-gray-500 mt-1 mb-3">
        Moved because of leave:{" "}
        {data.classes
          .map((c) => (c.originalStartsAt ? formatPlatformTime(new Date(c.originalStartsAt), true) : ""))
          .filter(Boolean)
          .join(", ")}
        . Last allowed day: {data.lastDate}.
      </p>

      <CustomDatePicker
        startDateKey={data.firstDate}
        endDateKey={data.lastDate}
        selected={dates}
        onToggle={toggle}
        onClear={() => setDates([])}
        isDisabled={blocked}
      />

      <div className="mt-3 space-y-2">
        {picked.map((date) => (
          <label key={date} className="flex items-center justify-between gap-3 text-xs font-semibold text-gray-600">
            {date}
            {data.hasWindows ? (
              <select
                value={times[date] ?? ""}
                onChange={(e) => setTimes((t) => ({ ...t, [date]: e.target.value }))}
                className={INPUT}
              >
                <option value="">Pick a time (IST)</option>
                {(data.days[date] ?? []).map((t) => (
                  <option key={t} value={t}>
                    {formatClockTime(t)}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="time"
                value={times[date] ?? ""}
                onChange={(e) => setTimes((t) => ({ ...t, [date]: e.target.value }))}
                className={INPUT}
              />
            )}
          </label>
        ))}
      </div>

      {error && (
        <p role="alert" className="mt-2 text-xs text-red-600">
          {error}
        </p>
      )}

      <button
        type="button"
        disabled={busy || !ready}
        onClick={confirm}
        className="mt-3 text-sm font-bold text-white bg-brand hover:bg-brand-dark disabled:opacity-50 px-4 py-2.5 rounded-full"
      >
        {busy ? "Saving…" : `Confirm ${picked.length} of ${total}`}
      </button>
    </section>
  );
}
