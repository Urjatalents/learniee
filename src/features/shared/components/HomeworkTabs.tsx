"use client";

import { pillFilter } from "@/features/parent/components/courses/pdUi";
import { HOMEWORK_TABS, type HomeworkTabKey } from "@/features/shared/utils/homeworkGroups";

/** Pending / Submitted / Reviewed switch, with a count on each. */
export default function HomeworkTabs({
  value,
  counts,
  onChange,
}: {
  value: HomeworkTabKey;
  counts: Record<HomeworkTabKey, number>;
  onChange: (tab: HomeworkTabKey) => void;
}) {
  return (
    <div role="tablist" aria-label="Homework status" className="mb-3.5 mt-5 flex flex-wrap gap-2">
      {HOMEWORK_TABS.map((t) => (
        <button
          key={t.key}
          type="button"
          role="tab"
          aria-selected={value === t.key}
          className={pillFilter(value === t.key)}
          onClick={() => onChange(t.key)}
        >
          {t.label} ({counts[t.key]})
        </button>
      ))}
    </div>
  );
}
