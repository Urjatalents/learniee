import Link from "next/link";
import { CalendarDays, ChevronRight } from "lucide-react";

/** Home screen link to the full calendar (replaces the old "This week" list). */
export default function OpenCalendarLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="flex items-center gap-3 rounded-[14px] border border-pd-line bg-white px-4 py-3.5 transition-colors hover:border-pd-brand hover:bg-pd-b50"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-pd-b50 text-pd-brand">
        <CalendarDays size={20} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block text-[15px] font-semibold text-pd-ink">Open calendar</b>
        <span className="block text-[13px] text-pd-ink3">See every upcoming class and demo.</span>
      </span>
      <ChevronRight size={18} aria-hidden="true" className="text-pd-ink3" />
    </Link>
  );
}
