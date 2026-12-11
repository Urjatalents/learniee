"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import {
  activeGroupLabel,
  isRoleNavActive,
  type RoleNavConfig,
} from "@/features/shared/components/nav/roleNav";

interface RoleNavMenuProps {
  config: RoleNavConfig;
  pathname: string;
  tab: string | null;
  /** Live counts by item id. */
  badges?: Partial<Record<string, number>>;
  onNavigate?: () => void;
}

const COUNT_PILL =
  "h-5 min-w-5 rounded-full bg-pd-amber-bg px-1.5 text-center text-[11px] font-semibold leading-5 text-pd-amber";

const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-pd-brand/40";

/**
 * Parent / Teacher menu with collapsible groups, same behaviour as the Admin
 * sidebar: the group holding the current page opens on its own, any group
 * can be opened or closed, and a closed group shows the total waiting inside.
 */
export default function RoleNavMenu({ config, pathname, tab, badges, onNavigate }: RoleNavMenuProps) {
  const current = activeGroupLabel(config, pathname, tab);
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(
    () => new Set(current ? [current] : []),
  );
  const [lastGroup, setLastGroup] = useState(current);

  // On a page change, open that page's group (others stay as they are).
  if (lastGroup !== current) {
    setLastGroup(current);
    if (current && !openGroups.has(current)) setOpenGroups(new Set(openGroups).add(current));
  }

  function toggle(label: string) {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      if (!next.delete(label)) next.add(label);
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-0.5">
      {config.groups.map((group, index) => {
        const links = group.ids.map((id) => {
          const item = config.items[id];
          const Icon = item.icon;
          const active = isRoleNavActive(config, item, pathname, tab);
          const count = badges?.[id] ?? 0;

          return (
            <Link
              key={id}
              href={item.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={`relative flex w-full items-center gap-3 rounded-[10px] px-3 py-[9px] text-left text-sm transition-colors duration-150 ${FOCUS} ${
                active
                  ? "bg-pd-b50 font-semibold text-pd-brand-d before:absolute before:-left-3 before:bottom-[9px] before:top-[9px] before:w-[3px] before:rounded-r-[3px] before:bg-pd-brand"
                  : "font-medium text-pd-ink2 hover:bg-pd-bg"
              }`}
            >
              <Icon size={20} strokeWidth={2} aria-hidden="true" className={active ? "text-pd-brand" : ""} />
              <span>{item.label}</span>
              {count > 0 && (
                <span aria-label={`${count} waiting`} className={`ml-auto ${COUNT_PILL}`}>
                  {count > 99 ? "99+" : count}
                </span>
              )}
            </Link>
          );
        });

        if (!group.label) {
          return (
            <div key={`group-${index}`} className={index > 0 ? "mt-1 border-t border-pd-line pt-1" : ""}>
              {links}
            </div>
          );
        }

        const label = group.label;
        const open = openGroups.has(label);
        const total = group.ids.reduce((sum, id) => sum + (badges?.[id] ?? 0), 0);

        return (
          <div key={label} className="mt-1">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => toggle(label)}
              className={`flex w-full items-center gap-2 rounded-[10px] px-3 py-[9px] text-left text-[13px] font-bold text-pd-ink2 transition-colors duration-150 hover:bg-pd-bg ${FOCUS}`}
            >
              <span className="flex-1">{label}</span>
              {!open && total > 0 && (
                <span title={`${total} waiting`} className={COUNT_PILL}>
                  {total > 99 ? "99+" : total}
                </span>
              )}
              <ChevronRight
                size={16}
                aria-hidden="true"
                className={`text-pd-ink3 transition-transform duration-200 ${open ? "rotate-90" : ""}`}
              />
            </button>

            {open && <div className="flex flex-col gap-0.5 pb-1.5 pt-0.5">{links}</div>}
          </div>
        );
      })}
    </div>
  );
}
