import type { LucideIcon } from "lucide-react";

/** One link in the Parent / Teacher side menu. */
export interface RoleNavItem {
  id: string;
  label: string;
  /** Shorter label for the phone bottom bar. */
  short?: string;
  /** Where the item links to. A `?tab=` in it makes this item one tab of a page. */
  href: string;
  icon: LucideIcon;
  /** Only highlighted on exactly this path (Home). */
  exact?: boolean;
  /** Extra prefixes that keep the item highlighted (detail pages, old routes). */
  matches?: string[];
}

/** A menu group. Groups without a label are plain links (like Admin's "Overview"). */
export interface RoleNavGroup {
  label?: string;
  ids: string[];
}

export interface RoleNavConfig {
  items: Record<string, RoleNavItem>;
  groups: RoleNavGroup[];
  /** Items on the phone bottom bar (the rest are in the "More" sheet). */
  bottomIds: string[];
}

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`);

function splitHref(href: string): { base: string; tab: string | null } {
  const [base, query = ""] = href.split("?");
  return { base, tab: new URLSearchParams(query).get("tab") };
}

/**
 * True when `item` is the page being shown. Items that share a path are the
 * tabs of one page: the one without `?tab=` is the default and wins whenever
 * the current tab is missing or belongs to none of its siblings.
 */
export function isRoleNavActive(
  config: RoleNavConfig,
  item: RoleNavItem,
  pathname: string,
  tab: string | null,
): boolean {
  const { base, tab: itemTab } = splitHref(item.href);

  if (item.exact) return pathname === base;

  if (under(pathname, base)) {
    if (itemTab) return tab === itemTab;

    const siblingTabs = Object.values(config.items)
      .map((other) => splitHref(other.href))
      .filter((other) => other.base === base && other.tab)
      .map((other) => other.tab);

    return !tab || !siblingTabs.includes(tab);
  }

  return (item.matches ?? []).some((p) => under(pathname, p));
}

/** Label of the group that holds the current page, if it is a labelled group. */
export function activeGroupLabel(
  config: RoleNavConfig,
  pathname: string,
  tab: string | null,
): string | null {
  for (const group of config.groups) {
    if (!group.label) continue;
    if (group.ids.some((id) => isRoleNavActive(config, config.items[id], pathname, tab))) {
      return group.label;
    }
  }
  return null;
}
