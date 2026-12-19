"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";

import {
  ACCOUNTS_NAV,
  isAccountsNavActive,
  type AccountsBadgeKey,
} from "@/features/accounts/config/accountsNav";
import { ACCOUNTS_FOCUS, cx } from "@/features/accounts/components/ui/accountsUi";

interface AccountsNavProps {
  pathname: string;
  badges: Record<AccountsBadgeKey, number>;
  openGroups: ReadonlySet<string>;
  onToggleGroup: (label: string) => void;
  onNavigate?: () => void;
}

const COUNT_PILL =
  "h-5 min-w-5 rounded-full bg-pd-amber-bg px-1.5 text-center text-[11px] font-bold leading-5 text-pd-amber";

/**
 * Sidebar menu with collapsible groups, same look as the Admin menu. Shared
 * by the desktop sidebar and the phone "All screens" sheet. The shell opens
 * the group holding the current page; a closed group shows the total waiting.
 */
export default function AccountsNav({
  pathname,
  badges,
  openGroups,
  onToggleGroup,
  onNavigate,
}: AccountsNavProps) {
  return (
    <div className="flex flex-col gap-0.5">
      {ACCOUNTS_NAV.map((group, index) => {
        const links = group.items.map((item) => {
          const active = isAccountsNavActive(item, pathname);
          const count = item.badgeKey ? badges[item.badgeKey] : 0;
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cx(
                "relative flex w-full items-center gap-3 rounded-[10px] px-3 py-[9px] text-left text-[14px] transition-colors duration-150",
                active
                  ? "bg-pd-b50 font-semibold text-pd-brand-d before:absolute before:-left-3 before:bottom-[9px] before:top-[9px] before:w-[3px] before:rounded-r-[3px] before:bg-pd-brand"
                  : "font-medium text-pd-ink2 hover:bg-pd-bg",
                ACCOUNTS_FOCUS,
              )}
            >
              <Icon size={20} strokeWidth={2} aria-hidden="true" className={active ? "text-pd-brand" : ""} />
              <span>{item.label}</span>
              {count > 0 && (
                <span aria-label={`${count} waiting`} className={cx("ml-auto", COUNT_PILL)}>
                  {count}
                </span>
              )}
            </Link>
          );
        });

        // The unlabeled first group is just "Overview": a plain link.
        if (!group.label) return <div key={`group-${index}`}>{links}</div>;

        const open = openGroups.has(group.label);
        const total = group.items.reduce(
          (sum, item) => sum + (item.badgeKey ? badges[item.badgeKey] : 0),
          0,
        );

        return (
          <div key={group.label} className="mt-1">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => onToggleGroup(group.label)}
              className={cx(
                "flex w-full items-center gap-2 rounded-[10px] px-3 py-[9px] text-left text-[13px] font-bold text-pd-ink2 transition-colors duration-150 hover:bg-pd-bg",
                ACCOUNTS_FOCUS,
              )}
            >
              <span className="flex-1">{group.label}</span>
              {!open && total > 0 && (
                <span title={`${total} waiting`} className={COUNT_PILL}>
                  {total}
                </span>
              )}
              <ChevronRight
                size={16}
                aria-hidden="true"
                className={cx("text-pd-ink3 transition-transform duration-200", open && "rotate-90")}
              />
            </button>

            {open && <div className="flex flex-col gap-0.5 pb-1.5 pt-0.5">{links}</div>}
          </div>
        );
      })}
    </div>
  );
}
