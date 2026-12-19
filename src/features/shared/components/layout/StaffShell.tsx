"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { LogOut } from "lucide-react";

import { ADMIN_FOCUS, cx } from "@/features/admin/components/ui/adminStyles";
import {
  STAFF_NAV,
  isStaffNavActive,
  type StaffRoleKey,
} from "@/features/shared/config/staffNav";
import { endSession } from "@/features/shared/utils/endSession";
import { logClientActivity } from "@/features/shared/utils/logClientActivity";

/**
 * Shared chrome for the small internal staff dashboards (HR, IT), redesigned
 * to match Admin (Dec 2026): 60px top bar, 260px sidebar from 1024px up and a
 * bottom bar below that. Mounted once by `src/app/hr/layout.tsx` and
 * `src/app/it/layout.tsx`, so pages render content only. Route protection
 * stays in `middleware.ts` and each page's own `requireHr()` / `requireIt()`.
 *
 * No notification bell: `requireNotificationRecipient` does not resolve HR or
 * IT logins yet (06-OPEN-DECISIONS.md #32).
 */
export default function StaffShell({
  role,
  children,
}: {
  role: StaffRoleKey;
  children: React.ReactNode;
}) {
  const config = STAFF_NAV[role];
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);

    // Log first: the logout route needs the cookie to know who is leaving.
    await logClientActivity("LOGOUT");
    await endSession();
    router.push("/login");
  }

  return (
    <div className="min-h-dvh bg-pd-bg font-sans text-[14px] leading-[1.55] text-pd-ink antialiased">
      <a
        href="#view"
        className="absolute -top-16 left-3 z-[200] rounded-full bg-pd-brand px-4 py-2 font-bold text-white focus:top-3"
      >
        Skip to content
      </a>

      <header className="fixed inset-x-0 top-0 z-50 flex h-[60px] items-center gap-3 border-b border-pd-line bg-white px-4">
        <Link
          href={config.homePath}
          aria-label={`Learniee ${config.label} home`}
          className={cx("flex min-h-11 items-center gap-2.5", ADMIN_FOCUS)}
        >
          <span className="grid size-[34px] place-items-center rounded-[10px] bg-pd-brand font-heading text-[21px] font-bold leading-none text-white">
            L
          </span>
          <b className="font-heading text-[23px] font-bold text-pd-brand">Learniee</b>
          <span className="ml-1 rounded-full bg-pd-b100 px-2.5 py-0.5 text-xs font-bold text-pd-brand-d">
            {config.label}
          </span>
        </Link>

        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          aria-label="Log out"
          className={cx(
            "ml-auto flex min-h-11 items-center gap-2 rounded-full px-3 font-semibold text-pd-ink2 transition-colors hover:bg-pd-b50 hover:text-pd-brand disabled:opacity-60",
            ADMIN_FOCUS,
          )}
        >
          <LogOut size={18} aria-hidden="true" />
          <span className="hidden sm:block">{loggingOut ? "Logging out…" : "Logout"}</span>
        </button>
      </header>

      <aside className="fixed bottom-0 left-0 top-[60px] z-40 hidden w-[260px] overflow-y-auto border-r border-pd-line bg-white px-3 pb-6 pt-2 lg:block">
        <nav aria-label={config.label} className="flex flex-col gap-0.5">
          {config.items.map((item) => {
            const active = isStaffNavActive(item, config.homePath, pathname);
            const Icon = item.icon;

            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "relative flex w-full items-center gap-3 rounded-[10px] px-3 py-[9px] text-left text-[14px] transition-colors duration-150",
                  active
                    ? "bg-pd-b50 font-semibold text-pd-brand-d before:absolute before:-left-3 before:bottom-[9px] before:top-[9px] before:w-[3px] before:rounded-r-[3px] before:bg-pd-brand"
                    : "font-medium text-pd-ink2 hover:bg-pd-bg",
                  ADMIN_FOCUS,
                )}
              >
                <Icon size={20} strokeWidth={2} aria-hidden="true" className={active ? "text-pd-brand" : ""} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      <nav
        aria-label={config.label}
        style={{ gridTemplateColumns: `repeat(${config.items.length}, minmax(0, 1fr))` }}
        className="fixed inset-x-0 bottom-0 z-50 grid border-t border-pd-line bg-white px-1 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom))] lg:hidden"
      >
        {config.items.map((item) => {
          const active = isStaffNavActive(item, config.homePath, pathname);
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cx(
                "flex flex-col items-center gap-0.5 rounded-[10px] py-1.5 text-xs",
                active ? "font-semibold text-pd-brand" : "font-medium text-pd-ink3",
                ADMIN_FOCUS,
              )}
            >
              <Icon size={22} aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <main className="pt-[60px] lg:pl-[260px]">
        <div
          id="view"
          tabIndex={-1}
          className="mx-auto max-w-[1160px] px-4 pb-[120px] pt-6 outline-none sm:px-6 sm:pt-8 lg:pb-12"
        >
          {children}
        </div>
      </main>
    </div>
  );
}
