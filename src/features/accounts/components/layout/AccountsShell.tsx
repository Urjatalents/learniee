"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LogOut, Menu, X } from "lucide-react";

import {
  ACCOUNTS_BOTTOM_NAV,
  accountsGroupOf,
  isAccountsNavActive,
  type AccountsBadgeKey,
} from "@/features/accounts/config/accountsNav";
import { useTuitionLedger } from "@/features/accounts/hooks/useTuitionLedger";
import {
  AccountsLedgerContext,
  useAccountsLedger,
} from "@/features/accounts/components/layout/AccountsLedgerContext";
import AccountsNav from "@/features/accounts/components/layout/AccountsNav";
import { ACCOUNTS_FOCUS, cx } from "@/features/accounts/components/ui/accountsUi";
import { endSession } from "@/features/shared/utils/endSession";
import { logClientActivity } from "@/features/shared/utils/logClientActivity";

function useBadges(): Record<AccountsBadgeKey, number> {
  const { summary } = useAccountsLedger();

  return {
    pendingVerification: summary?.pendingVerificationCount ?? 0,
    queuedForPayment: summary?.queuedForPaymentCount ?? 0,
  };
}

/** Fixed 60px top bar: logo + role pill, Logout. */
function AccountsTopBar() {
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
    <header className="fixed inset-x-0 top-0 z-50 flex h-[60px] items-center gap-3 border-b border-pd-line bg-white px-4">
      <Link
        href="/accounts"
        aria-label="Learniee Accounts home"
        className={cx("flex min-h-11 items-center gap-2.5", ACCOUNTS_FOCUS)}
      >
        <span className="grid size-[34px] place-items-center rounded-[10px] bg-pd-brand font-heading text-[21px] font-bold leading-none text-white">
          L
        </span>
        <b className="font-heading text-[23px] font-bold text-pd-brand">Learniee</b>
        <span className="ml-1 rounded-full bg-pd-b100 px-2.5 py-0.5 text-xs font-bold text-pd-brand-d">
          Accounts
        </span>
      </Link>

      <button
        type="button"
        onClick={handleLogout}
        disabled={loggingOut}
        aria-label="Log out"
        className={cx(
          "ml-auto flex min-h-11 items-center gap-2 rounded-full px-3 font-semibold text-pd-ink2 transition-colors hover:bg-pd-b50 hover:text-pd-brand disabled:opacity-60",
          ACCOUNTS_FOCUS,
        )}
      >
        <LogOut size={18} aria-hidden="true" />
        <span className="hidden sm:block">{loggingOut ? "Logging out…" : "Logout"}</span>
      </button>
    </header>
  );
}

/** Phone / tablet bottom bar: four shortcuts + "More" (hidden from 1024px up). */
function AccountsBottomNav({
  pathname,
  badges,
  onOpenMore,
}: {
  pathname: string;
  badges: Record<AccountsBadgeKey, number>;
  onOpenMore: () => void;
}) {
  const onShortcut = ACCOUNTS_BOTTOM_NAV.some(({ item }) => isAccountsNavActive(item, pathname));

  const itemClass = (active: boolean) =>
    cx(
      "relative flex flex-col items-center gap-0.5 rounded-[10px] py-1.5 text-xs",
      active ? "font-semibold text-pd-brand" : "font-medium text-pd-ink3",
      ACCOUNTS_FOCUS,
    );

  return (
    <nav
      aria-label="Accounts"
      className="fixed inset-x-0 bottom-0 z-50 grid grid-cols-5 border-t border-pd-line bg-white px-1 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom))] lg:hidden"
    >
      {ACCOUNTS_BOTTOM_NAV.map(({ label, item }) => {
        const active = isAccountsNavActive(item, pathname);
        const count = item.badgeKey ? badges[item.badgeKey] : 0;
        const Icon = item.icon;

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={itemClass(active)}
          >
            <Icon size={22} aria-hidden="true" />
            <span>{label}</span>
            {count > 0 && (
              <i className="absolute left-[calc(50%+6px)] top-px h-4 min-w-4 rounded-full bg-pd-red px-1 text-center text-[10px] font-bold not-italic leading-4 text-white">
                {count}
              </i>
            )}
          </Link>
        );
      })}

      <button type="button" onClick={onOpenMore} className={itemClass(!onShortcut)}>
        <Menu size={22} aria-hidden="true" />
        <span>More</span>
      </button>
    </nav>
  );
}

/** "All screens" dialog opened from the bottom bar (native <dialog>: focus trap + Escape). */
function AccountsMoreSheet({
  open,
  onClose,
  pathname,
  badges,
  openGroups,
  onToggleGroup,
}: {
  open: boolean;
  onClose: () => void;
  pathname: string;
  badges: Record<AccountsBadgeKey, number>;
  openGroups: ReadonlySet<string>;
  onToggleGroup: (label: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;

    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="accounts-sheet-title"
      onClose={onClose}
      onClick={(event) => {
        // A click on the dimmed backdrop lands on the <dialog> element itself.
        if (event.target === ref.current) onClose();
      }}
      className="m-auto max-h-[calc(100dvh-32px)] w-[min(480px,calc(100vw-32px))] overflow-auto rounded-2xl border-0 bg-white p-0 text-pd-ink shadow-[0_16px_40px_-12px_rgba(23,23,43,0.35)] backdrop:bg-[rgba(28,24,51,0.5)] open:animate-pop-in"
    >
      {open && (
        <>
          <div className="flex items-start justify-between gap-3 px-5 pb-2 pt-5">
            <h2 id="accounts-sheet-title" className="font-heading text-[20px] font-semibold">
              All screens
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className={cx(
                "grid size-11 place-items-center rounded-[10px] text-pd-ink2 hover:bg-pd-b50 hover:text-pd-brand",
                ACCOUNTS_FOCUS,
              )}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>

          <div className="px-5 pb-5">
            <AccountsNav
              pathname={pathname}
              badges={badges}
              openGroups={openGroups}
              onToggleGroup={onToggleGroup}
              onNavigate={onClose}
            />
          </div>
        </>
      )}
    </dialog>
  );
}

function AccountsChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const badges = useBadges();

  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(() => {
    const group = accountsGroupOf(pathname);

    return new Set(group ? [group] : []);
  });
  const [sheetOpen, setSheetOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);

  // On every page change: open that page's group and close the sheet.
  // Done while rendering, so there is no flash.
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setSheetOpen(false);

    const group = accountsGroupOf(pathname);

    if (group && !openGroups.has(group)) setOpenGroups(new Set(openGroups).add(group));
  }

  function toggleGroup(label: string) {
    setOpenGroups((current) => {
      const next = new Set(current);

      if (!next.delete(label)) next.add(label);

      return next;
    });
  }

  return (
    <div className="min-h-dvh bg-pd-bg font-sans text-[14px] leading-[1.55] text-pd-ink antialiased">
      <a
        href="#view"
        className="absolute -top-16 left-3 z-[200] rounded-full bg-pd-brand px-4 py-2 font-bold text-white focus:top-3"
      >
        Skip to content
      </a>

      <AccountsTopBar />

      <aside className="fixed bottom-0 left-0 top-[60px] z-40 hidden w-[260px] overflow-y-auto border-r border-pd-line bg-white px-3 pb-6 pt-2 lg:block">
        <AccountsNav
          pathname={pathname}
          badges={badges}
          openGroups={openGroups}
          onToggleGroup={toggleGroup}
        />
      </aside>

      <AccountsBottomNav pathname={pathname} badges={badges} onOpenMore={() => setSheetOpen(true)} />
      <AccountsMoreSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        pathname={pathname}
        badges={badges}
        openGroups={openGroups}
        onToggleGroup={toggleGroup}
      />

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

/**
 * Chrome for every `/accounts` screen, redesigned to match Admin (Dec 2026):
 * 60px top bar, 260px sidebar with collapsible groups from 1024px up, bottom
 * bar + "All screens" sheet below that. Mounted once by
 * `src/app/accounts/layout.tsx`, so pages render content only. Route
 * protection stays in `middleware.ts` and each page's `requireAdminOrAccounts()`.
 *
 * Deliberately no notification bell: `requireNotificationRecipient` does not
 * resolve an Accounts-role login yet (06-OPEN-DECISIONS.md #32).
 */
export default function AccountsShell({ children }: { children: React.ReactNode }) {
  const ledger = useTuitionLedger();

  return (
    <AccountsLedgerContext.Provider value={ledger}>
      <AccountsChrome>{children}</AccountsChrome>
    </AccountsLedgerContext.Provider>
  );
}
