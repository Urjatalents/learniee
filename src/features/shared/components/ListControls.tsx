"use client";

import { pillFilter } from "@/features/parent/components/courses/pdUi";

/** Shared controls for the grouped Messages and Homework lists. */

export type GroupBy = "student" | "course";

export interface Option {
  value: string;
  label: string;
}

const SELECT =
  "h-10 rounded-xl border border-pd-line2 bg-white px-3 text-sm text-pd-ink outline-none focus:border-pd-brand focus:ring-4 focus:ring-pd-b100";

export function Pills({
  options,
  value,
  onChange,
}: {
  options: Option[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={pillFilter(value === o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function GroupBySelect({ value, onChange }: { value: GroupBy; onChange: (v: GroupBy) => void }) {
  return (
    <select
      aria-label="Group by"
      className={SELECT}
      value={value}
      onChange={(e) => onChange(e.target.value as GroupBy)}
    >
      <option value="student">Group by student</option>
      <option value="course">Group by course</option>
    </select>
  );
}

export function FilterSelect({
  label,
  allLabel,
  options,
  value,
  onChange,
}: {
  label: string;
  allLabel: string;
  options: Option[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <select aria-label={label} className={`${SELECT} max-w-full`} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">{allLabel}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

/** Unique {value,label} pairs, sorted by label. */
export function uniqueOptions<T>(items: T[], value: (i: T) => string, label: (i: T) => string): Option[] {
  const map = new Map(items.map((i) => [value(i), label(i)]));

  return [...map].map(([v, l]) => ({ value: v, label: l })).sort((a, b) => a.label.localeCompare(b.label));
}

/** Splits items into groups, keeping the order in which groups first appear. */
export function groupItems<T>(items: T[], key: (i: T) => string): { key: string; items: T[] }[] {
  const map = new Map<string, T[]>();

  for (const item of items) {
    const k = key(item);
    const list = map.get(k);

    if (list) list.push(item);
    else map.set(k, [item]);
  }

  return [...map].map(([k, list]) => ({ key: k, items: list }));
}
