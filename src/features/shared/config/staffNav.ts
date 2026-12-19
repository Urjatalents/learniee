import { AlertCircle, KeyRound, LayoutDashboard, type LucideIcon } from "lucide-react";

export type StaffRoleKey = "hr" | "it";

export interface StaffNavItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

export interface StaffNavConfig {
  /** Pill next to the logo, e.g. "HR". */
  label: string;
  homePath: string;
  items: StaffNavItem[];
}

/** Single source of truth for the HR and IT sidebars / bottom bars. */
export const STAFF_NAV: Record<StaffRoleKey, StaffNavConfig> = {
  hr: {
    label: "HR",
    homePath: "/hr",
    items: [
      { label: "Overview", href: "/hr", icon: LayoutDashboard },
      { label: "Complaints", href: "/hr/complaints", icon: AlertCircle },
    ],
  },
  it: {
    label: "IT",
    homePath: "/it",
    items: [
      { label: "Overview", href: "/it", icon: LayoutDashboard },
      { label: "Account access", href: "/it/account-access", icon: KeyRound },
      { label: "Complaints", href: "/it/complaints", icon: AlertCircle },
    ],
  },
};

/** The home page only matches exactly; every other item matches its sub-paths too. */
export function isStaffNavActive(item: StaffNavItem, homePath: string, pathname: string): boolean {
  if (item.href === homePath) return pathname === homePath;

  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
