"use client";

import type { CalEvent } from "@/features/parent/components/calendar/calendarLogic";
import { kcStyle } from "@/features/parent/components/home/HomeBits";
import {
  blockName,
  clashingIds,
  dateKeyOf,
  timeRange,
  type PlanBlock,
} from "@/features/shared/components/planner/plannerLogic";

interface Props {
  days: Date[];
  byDay: Map<string, PlanBlock[]>;
  colorOf: (e: CalEvent) => string | null;
  onOpen: (block: PlanBlock) => void;
}

const STATE_LABEL = { upcoming: "", held: "Held", missed: "Missed" } as const;

/** A readable list, day by day. Empty days are skipped. */
export default function AgendaList({ days, byDay, colorOf, onOpen }: Props) {
  const filled = days.filter((d) => (byDay.get(dateKeyOf(d)) ?? []).length > 0);

  if (filled.length === 0) {
    return (
      <p className="rounded-2xl border border-pd-line bg-white p-8 text-center text-sm text-pd-ink3">
        Nothing booked in this period.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {filled.map((d) => {
        const list = byDay.get(dateKeyOf(d)) ?? [];
        const clashes = clashingIds(list);

        return (
          <section key={dateKeyOf(d)} className="overflow-hidden rounded-2xl border border-pd-line bg-white">
            <h3 className="flex justify-between bg-pd-b50 px-4 py-2 text-sm font-semibold text-pd-ink">
              {d.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" })}
              <span className="font-medium text-pd-ink3">{list.length} booked</span>
            </h3>

            {list.map((b) => {
              const first = b.members[0];
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onOpen(b)}
                  style={kcStyle(b.members.length > 1 ? null : colorOf(first))}
                  className="flex w-full items-center gap-3 border-t border-pd-line px-4 py-2.5 text-left transition-colors hover:bg-pd-b50"
                >
                  <i className="h-9 w-1 shrink-0 rounded-full bg-(--kc)" />
                  <span className="w-[132px] shrink-0 text-xs font-semibold text-pd-ink2">{timeRange(b)}</span>
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-sm font-medium text-pd-ink">{blockName(b)}</b>
                    <small className="block truncate text-xs text-pd-ink3">
                      {[first.title, first.teacherName, first.kind === "demo" ? "Demo" : "", STATE_LABEL[first.state]]
                        .filter(Boolean)
                        .join(" · ")}
                    </small>
                  </span>
                  {clashes.has(b.id) && (
                    <span className="rounded-full bg-pd-red-bg px-2 py-0.5 text-[11px] font-semibold text-pd-red">
                      Overlap
                    </span>
                  )}
                </button>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
