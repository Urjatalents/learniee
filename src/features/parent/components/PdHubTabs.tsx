"use client";

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import type { HubTab } from "@/features/shared/components/HubTabs";

export interface PdHubTab extends HubTab {
  /** Replaces the page heading while this tab is open (a tab that is its own page in the design). */
  heading?: { title: string; subtitle?: string; action?: ReactNode };
  /** Hides the pill bar while this tab is open. */
  standalone?: boolean;
}

interface Props {
  title: string;
  subtitle?: string;
  tabs: PdHubTab[];
  defaultTab?: string;
  /** Optional button(s) on the right of the heading. */
  action?: ReactNode;
  /**
   * Each tab is its own page, reached from the side menu: no pill bar, and the
   * heading is the tab's own (`heading`, else its label). The default tab keeps
   * the page title, subtitle and action.
   */
  asPages?: boolean;
  /** Old `?tab=` values that now live on another page: tab key → target URL. */
  redirectTabs?: Record<string, string>;
}

/** `target` plus every query parameter of `current` except `tab`. */
function withCarriedParams(target: string, current: URLSearchParams): string {
  const [base, query = ""] = target.split("?");
  const qs = new URLSearchParams(query);

  current.forEach((value, key) => {
    if (key !== "tab" && !qs.has(key)) qs.append(key, value);
  });

  const out = qs.toString();
  return out ? `${base}?${out}` : base;
}

/**
 * Parent-design page: heading + pill tabs (driven by `?tab=`, so every tab is
 * linkable and Back works) + the active tab's content. Render inside <Suspense>.
 */
export default function PdHubTabs({
  title: pageTitle,
  subtitle: pageSubtitle,
  tabs,
  defaultTab,
  action: pageAction,
  asPages = false,
  redirectTabs,
}: Props) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const requested = searchParams.get("tab");
  const redirectTo = requested ? redirectTabs?.[requested] : undefined;

  useEffect(() => {
    if (redirectTo) router.replace(withCarriedParams(redirectTo, searchParams));
  }, [redirectTo, router, searchParams]);

  const fallback = tabs.find((t) => t.key === defaultTab) ?? tabs[0];
  const active = tabs.find((t) => t.key === requested) ?? fallback;
  const isDefault = active.key === fallback.key;

  const head = active.heading;
  const title = head?.title ?? (asPages && !isDefault ? active.label : pageTitle);
  const subtitle = head ? head.subtitle : asPages && !isDefault ? undefined : pageSubtitle;
  const action = head ? head.action : asPages && !isDefault ? undefined : pageAction;

  if (redirectTo) return null;

  return (
    <div className="mx-auto max-w-[1160px] px-4 pb-12 pt-6 sm:px-6 sm:pt-8">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-heading text-[26px] font-semibold leading-[1.15] text-pd-ink outline-none sm:text-[32px]">
            {title}
          </h1>
          {subtitle && <p className="text-sm text-pd-ink3">{subtitle}</p>}
        </div>
        {action}
      </header>

      {!active.standalone && !asPages && (
        <div
          role="tablist"
          aria-label={`${title} sections`}
          className="mt-4 flex w-max max-w-full gap-0.5 overflow-x-auto rounded-full bg-pd-b50 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {tabs
            .filter((t) => !t.hidden || t.key === active.key)
            .map((tab) => {
              const on = tab.key === active.key;
              return (
                <Link
                  key={tab.key}
                  role="tab"
                  aria-selected={on}
                  href={`${pathname}?tab=${encodeURIComponent(tab.key)}`}
                  scroll={false}
                  className={`flex h-[38px] shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] transition-colors min-[481px]:px-4 ${
                    on
                      ? "bg-white font-semibold text-pd-brand-d"
                      : "font-medium text-pd-ink2 hover:text-pd-brand-d"
                  }`}
                >
                  {tab.label}
                  {tab.badge ? (
                    <span className="min-w-[18px] rounded-full bg-pd-amber-bg px-1.5 text-center text-[11px] leading-[18px] text-pd-amber">
                      {tab.badge}
                    </span>
                  ) : null}
                </Link>
              );
            })}
        </div>
      )}

      <div role="tabpanel" key={active.key}>
        {active.content}
      </div>
    </div>
  );
}
