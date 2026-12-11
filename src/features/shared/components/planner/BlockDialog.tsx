"use client";

import { useEffect } from "react";
import Link from "next/link";
import { X } from "lucide-react";

import { PD_BTN_PRI_SM } from "@/features/parent/components/courses/pdUi";
import { timeRange, type PlanBlock } from "@/features/shared/components/planner/plannerLogic";

/** Details of one block; a group class lists every student. */
export default function BlockDialog({ block, onClose }: { block: PlanBlock; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const first = block.members[0];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={first.title}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[80vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-heading text-lg font-semibold text-pd-ink">{first.title}</h2>
            <p className="text-sm text-pd-ink3">
              {block.start.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })} ·{" "}
              {timeRange(block)} IST
              {first.kind === "demo" ? " · Demo" : ""}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-1.5 hover:bg-pd-b50">
            <X size={18} />
          </button>
        </div>

        <ul className="mt-4 divide-y divide-pd-line">
          {block.members.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0">
                <b className="block truncate text-sm font-medium text-pd-ink">{m.studentName}</b>
                <small className="text-xs text-pd-ink3">
                  {[m.teacherName, m.state === "held" ? "Held" : m.state === "missed" ? "Missed" : "Upcoming"]
                    .filter(Boolean)
                    .join(" · ")}
                </small>
              </span>
              {m.href && (
                <Link href={m.href} className={PD_BTN_PRI_SM}>
                  Open
                </Link>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
