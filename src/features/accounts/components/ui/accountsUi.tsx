import Link from "next/link";
import { ChevronRight, Search } from "lucide-react";
import type { ReactNode } from "react";

import { Modal } from "@/components/ui/modal";

/**
 * Presentational pieces shared by every Accounts screen. Redesigned (Dec 2026)
 * to match the Admin screens: colours are the `pd-*` tokens in globals.css.
 * Self-contained (it no longer borrows the older Admin primitives). No hooks,
 * so it is safe in both server and client components.
 */

export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

/** Keyboard focus ring used across the Accounts chrome. */
export const ACCOUNTS_FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pd-brand";

/* ------------------------------ Page header ------------------------------ */

interface Crumb {
  label: string;
  href?: string;
}

/** Breadcrumb, title and one-line description, with optional actions on the right. */
export function AccountsPageHeader({
  crumbs,
  title,
  description,
  actions,
}: {
  crumbs?: Crumb[];
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {crumbs && crumbs.length > 0 && (
          <nav
            aria-label="Breadcrumb"
            className="mb-1 flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-pd-ink3"
          >
            {crumbs.map((crumb, index) => (
              <span key={`${crumb.label}-${index}`} className="inline-flex items-center gap-1.5">
                {index > 0 && <ChevronRight size={12} aria-hidden="true" />}
                {crumb.href ? (
                  <Link href={crumb.href} className="text-pd-brand hover:underline">
                    {crumb.label}
                  </Link>
                ) : (
                  <span>{crumb.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}
        <h1 className="font-heading text-[28px] font-semibold leading-tight text-balance outline-none sm:text-[32px]">
          {title}
        </h1>
        {description && <p className="mt-0.5 max-w-[62ch] text-[14px] text-pd-ink3">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Standard page column: 24px between blocks. */
export function AccountsPage({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-6">{children}</div>;
}

/* --------------------------------- Surfaces -------------------------------- */

export function AccountsPanel({
  children,
  className,
  padded = false,
}: {
  children: ReactNode;
  className?: string;
  padded?: boolean;
}) {
  return (
    <div className={cx("rounded-2xl border border-pd-line bg-white", padded && "p-5 sm:p-6", className)}>
      {children}
    </div>
  );
}

export function AccountsEmpty({ message }: { message: string }) {
  return (
    <AccountsPanel className="px-6 py-12 text-center">
      <p className="text-[14px] text-pd-ink3">{message}</p>
    </AccountsPanel>
  );
}

export function AccountsLoading({ message = "Loading…" }: { message?: string }) {
  return (
    <AccountsPanel className="px-6 py-12 text-center">
      <p role="status" className="text-[14px] text-pd-ink3">
        {message}
      </p>
    </AccountsPanel>
  );
}

export function AccountsError({ children }: { children: ReactNode }) {
  if (!children) return null;

  return (
    <div
      role="alert"
      className="rounded-xl border border-[#efcdca] bg-pd-red-bg px-4 py-3 text-[14px] font-semibold text-pd-red"
    >
      {children}
    </div>
  );
}

/* --------------------------------- Controls -------------------------------- */

/** Shared control styling for form fields inside Accounts panels. */
export const accountsInputClass =
  "h-[42px] w-full rounded-xl border border-pd-line2 bg-white px-3.5 text-[14px] text-pd-ink outline-none placeholder:text-pd-ink3/70 focus:border-pd-brand focus:ring-4 focus:ring-pd-b100 disabled:bg-pd-bg disabled:text-pd-ink2";

export const accountsTextareaClass =
  "w-full rounded-xl border border-pd-line2 bg-white px-3.5 py-2.5 text-[14px] text-pd-ink outline-none placeholder:text-pd-ink3/70 focus:border-pd-brand focus:ring-4 focus:ring-pd-b100 disabled:bg-pd-bg disabled:text-pd-ink2";

type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

const BUTTON_BASE =
  "inline-flex min-h-11 items-center justify-center gap-2 whitespace-nowrap rounded-[10px] px-4 text-[14px] font-semibold transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50";

const BUTTON_VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-pd-brand text-white hover:bg-pd-brand-d",
  secondary: "border border-pd-line2 bg-white text-pd-ink hover:border-pd-brand hover:text-pd-brand",
  danger: "bg-pd-red text-white hover:bg-[#a51f19]",
  ghost: "text-pd-brand-d hover:bg-pd-b50",
};

/** Class string for `<Link>` / `<a>` buttons and plain `<button>`s alike. */
export function accountsButtonClass(variant: ButtonVariant = "primary", className?: string) {
  return cx(BUTTON_BASE, BUTTON_VARIANTS[variant], ACCOUNTS_FOCUS, className);
}

/** Outlined red button for "Reject" style actions. */
export const rejectButtonClass = cx(BUTTON_BASE, "border border-[#efcdca] bg-white text-pd-red hover:bg-pd-red-bg", ACCOUNTS_FOCUS);

/* ---------------------------------- Pills ---------------------------------- */

export type PillTone = "brand" | "warn" | "good" | "bad" | "neutral" | "dark";

const PILL_TONES: Record<PillTone, string> = {
  brand: "bg-pd-b100 text-pd-brand-d",
  warn: "bg-pd-amber-bg text-pd-amber",
  good: "bg-pd-green-bg text-pd-green",
  bad: "bg-pd-red-bg text-pd-red",
  neutral: "border border-pd-line bg-pd-bg text-pd-ink2",
  dark: "bg-pd-ink text-white",
};

export function AccountsPill({
  tone = "brand",
  children,
  className,
}: {
  tone?: PillTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold",
        PILL_TONES[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

/* --------------------------------- Dialog ---------------------------------- */

/** Centered dialog. Escape or a backdrop click calls `onClose`. */
export function AccountsDialog({
  title,
  subtitle,
  onClose,
  children,
  footer,
  wide = false,
}: {
  title: string;
  subtitle?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer: ReactNode;
  wide?: boolean;
}) {
  return (
    <Modal
      label={title}
      onClose={onClose}
      backdropClassName="bg-pd-ink/40"
      panelClassName={cx("rounded-2xl bg-white p-6 text-pd-ink shadow-xl", wide ? "max-w-lg" : "max-w-md")}
    >
      <h2 className="font-heading text-xl font-semibold">{title}</h2>
      {subtitle && <p className="mt-1 truncate text-[14px] text-pd-ink3">{subtitle}</p>}
      <div className="mt-4">{children}</div>
      <div className="mt-5 flex flex-wrap justify-end gap-2">{footer}</div>
    </Modal>
  );
}

/* ---------------------------------- Tables --------------------------------- */

export const accountsThClass =
  "bg-pd-bg px-5 py-3 text-xs font-bold uppercase tracking-[0.06em] text-pd-ink3 first:pl-6 last:pr-6";
export const accountsTdClass = "px-5 py-3.5 align-middle first:pl-6 last:pr-6";
export const accountsRowClass = "border-t border-pd-line hover:bg-pd-b50/50";

export { accountsRowClass as rowClass, accountsTdClass as tdClass, accountsThClass as thClass };

export const numClass = "text-right tabular-nums";

/* ---------------------------------- KPI strip --------------------------------- */

export type KpiTone = "default" | "warn" | "brand" | "good" | "bad";

export interface KpiItem {
  label: string;
  value: ReactNode;
  tone?: KpiTone;
  /** Small line under the value, e.g. "Tuition + Demo". */
  note?: string;
  /** Optional button/link shown under the value. */
  action?: ReactNode;
}

const KPI_VALUE_TONE: Record<KpiTone, string> = {
  default: "text-pd-ink",
  warn: "text-[#9a5a06]",
  brand: "text-pd-brand-d",
  good: "text-pd-green",
  bad: "text-pd-red",
};

// Static class names (Tailwind can't see interpolated ones).
const KPI_GRID: Record<number, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 sm:grid-cols-2",
  3: "grid-cols-1 md:grid-cols-3",
  4: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4",
};

/** A single panel of headline numbers separated by hairlines. */
export function AccountsKpiStrip({ items, bare = false }: { items: KpiItem[]; bare?: boolean }) {
  const grid = KPI_GRID[Math.min(Math.max(items.length, 1), 4)];

  const strip = (
    <dl className={cx("grid gap-px bg-pd-line", grid)}>
        {items.map((item) => {
          const warn = item.tone === "warn";

          return (
            <div
              key={item.label}
              className={cx("flex flex-col px-5 py-[18px] sm:px-[22px]", warn ? "bg-pd-amber-bg" : "bg-white")}
            >
              <dt
                className={cx(
                  "text-[13px] font-bold uppercase tracking-[0.06em]",
                  warn ? "text-[#9a5a06]" : "text-pd-ink3",
                )}
              >
                {item.label}
              </dt>
              <dd
                className={cx(
                  "mt-1.5 font-heading text-[28px] font-bold leading-tight tabular-nums",
                  KPI_VALUE_TONE[item.tone ?? "default"],
                )}
              >
                {item.value}
              </dd>
              {item.note && (
                <span className="mt-1 text-[13px] font-semibold text-pd-ink3">{item.note}</span>
              )}
              {item.action && <div className="mt-2.5">{item.action}</div>}
            </div>
          );
        })}
    </dl>
  );

  // `bare` drops the panel chrome when the strip sits inside another panel.
  return bare ? strip : <AccountsPanel className="overflow-hidden">{strip}</AccountsPanel>;
}

/* ----------------------------- Panel header / toolbar ----------------------------- */

export function AccountsPanelHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-pd-line px-5 py-4">
      <div className="min-w-0">
        <h2 className="font-heading text-[19px] font-bold leading-tight text-pd-ink">{title}</h2>
        {description && <p className="mt-0.5 text-[14px] text-pd-ink3">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** The tinted filter row above a table. Put a spacer + action last. */
export function AccountsFilterBar({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end gap-3 border-b border-pd-line bg-pd-bg px-5 py-4">
      {children}
    </div>
  );
}

export function AccountsFilterField({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0 max-w-full">
      <label htmlFor={htmlFor} className="mb-1 block text-[13px] font-bold text-pd-ink3">
        {label}
      </label>
      {children}
    </div>
  );
}

/** Search box / select styling inside a filter bar. */
export const filterControlClass = cx(accountsInputClass, "sm:w-[220px]");

export function FilterSpacer() {
  return <span className="hidden flex-1 sm:block" aria-hidden="true" />;
}

/* ------------------------------------ Buttons ------------------------------------ */

export function ExportLink({ href, label = "Download Excel (.xlsx)" }: { href: string; label?: string }) {
  return (
    <a href={href} className={accountsButtonClass("secondary")}>
      {label}
    </a>
  );
}

/* ------------------------------------- Pills -------------------------------------- */

/** Status pill with a leading dot. */
export function StatusPill({ tone = "brand", children }: { tone?: PillTone; children: ReactNode }) {
  return (
    <AccountsPill tone={tone}>
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {children}
    </AccountsPill>
  );
}

/* ------------------------------------- Tables ------------------------------------- */

/** Horizontally scrollable table body inside a panel. */
export function AccountsTable({ children, minWidth = 900 }: { children: ReactNode; minWidth?: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-[14px]" style={{ minWidth }}>
        {children}
      </table>
    </div>
  );
}

export function TableMessageRow({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-5 py-10 text-center text-[14px] text-pd-ink3">
        {children}
      </td>
    </tr>
  );
}

/** Two-line cell: main text with a smaller muted line under it. */
export function TwoLine({ primary, secondary }: { primary: ReactNode; secondary?: ReactNode }) {
  return (
    <>
      <span className="block">{primary}</span>
      {secondary ? <span className="mt-0.5 block text-[13px] text-pd-ink3">{secondary}</span> : null}
    </>
  );
}

export const tfootCellClass =
  "bg-pd-bg px-5 py-3.5 font-bold first:pl-6 last:pr-6 border-t border-pd-line";

/* ---------------------------------- Pagination ----------------------------------- */

export function AccountsPagination({
  from,
  to,
  total,
  page,
  pageCount,
  onPage,
  noun = "results",
  extra,
}: {
  from: number;
  to: number;
  total: number;
  page: number;
  pageCount: number;
  onPage: (next: number) => void;
  noun?: string;
  extra?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-pd-line px-5 py-3 text-sm text-pd-ink3">
      <span>
        {total === 0 ? `No ${noun}` : `Showing ${from}–${to} of ${total} ${noun}`}
        {extra}
      </span>
      <span className="flex gap-2">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          className={accountsButtonClass("secondary")}
        >
          Previous
        </button>
        <button
          type="button"
          disabled={page >= pageCount}
          onClick={() => onPage(page + 1)}
          className={accountsButtonClass("secondary")}
        >
          Next
        </button>
      </span>
    </div>
  );
}

/* -------------------------------- Progress indicators ------------------------------ */

/** Slim horizontal bar, used in the compact cycles table on the overview. */
export function ProgressBar({ done, total }: { done: number; total: number }) {
  const safeTotal = total > 0 ? total : 1;
  const pct = Math.min(100, Math.max(0, Math.round((done / safeTotal) * 100)));

  return (
    <div className="flex items-center gap-2.5" title={`${done} of ${total} sessions this cycle`}>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label="Sessions completed this cycle"
        className="h-1.5 w-20 overflow-hidden rounded-full bg-[#e5dcf3]"
      >
        <div className="h-full rounded-full bg-pd-brand" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-[13px] tabular-nums text-pd-ink3">
        {done}/{total}
      </span>
    </div>
  );
}

/** Small ring + "X / Y" label, used in the full ongoing-cycles table. */
export function ProgressRing({ done, total }: { done: number; total: number }) {
  const safeTotal = total > 0 ? total : 1;
  const ratio = Math.min(1, Math.max(0, done / safeTotal));
  const radius = 14;
  const circumference = 2 * Math.PI * radius;

  return (
    <div className="flex items-center gap-2" title={`${done} of ${total} sessions this cycle`}>
      <svg width="36" height="36" viewBox="0 0 36 36" role="img" aria-label="Cycle progress" className="shrink-0">
        <circle cx="18" cy="18" r={radius} fill="none" stroke="#e5dcf3" strokeWidth="5" />
        <circle
          cx="18"
          cy="18"
          r={radius}
          fill="none"
          stroke="#5931a2"
          strokeWidth="5"
          strokeDasharray={`${(circumference * ratio).toFixed(2)} ${circumference.toFixed(2)}`}
          transform="rotate(-90 18 18)"
        />
      </svg>
      <span className="text-[13px] tabular-nums">
        {done} / {total}
      </span>
    </div>
  );
}
