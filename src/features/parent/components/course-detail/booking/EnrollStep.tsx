"use client";

import type { ReactNode } from "react";
import { Check } from "lucide-react";

interface Props {
  number: number;
  title: string;
  /** One-line answer shown while the step is closed. */
  summary?: string;
  open: boolean;
  done: boolean;
  disabled?: boolean;
  onOpen: () => void;
  children: ReactNode;
}

/** One numbered step of the enrollment flow; only the open step shows its fields. */
export default function EnrollStep({
  number,
  title,
  summary,
  open,
  done,
  disabled = false,
  onOpen,
  children,
}: Props) {
  return (
    <section className="border-b border-violet-100 last:border-b-0">
      <button
        type="button"
        onClick={onOpen}
        disabled={disabled}
        aria-expanded={open}
        className="flex w-full items-center gap-3 py-3 text-left disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span
          className={`grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold ${
            open ? "bg-brand text-white" : done ? "bg-violet-100 text-brand-dark" : "bg-gray-100 text-gray-500"
          }`}
        >
          {done && !open ? <Check size={13} /> : number}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-gray-800">{title}</span>
          {!open && summary && <span className="block truncate text-xs text-gray-500">{summary}</span>}
        </span>
        {!open && done && <span className="text-xs font-bold text-brand-dark">Change</span>}
      </button>
      {open && <div className="pb-4">{children}</div>}
    </section>
  );
}
