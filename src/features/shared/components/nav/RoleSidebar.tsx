"use client";

import { Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { LogOut } from "lucide-react";

import RoleNavMenu from "@/features/shared/components/nav/RoleNavMenu";
import type { RoleNavConfig } from "@/features/shared/components/nav/roleNav";

interface RoleSidebarProps {
  config: RoleNavConfig;
  onLogout: () => void;
  badges?: Partial<Record<string, number>>;
}

function SidebarInner({ config, onLogout, badges }: RoleSidebarProps) {
  const pathname = usePathname() ?? "";
  const tab = useSearchParams().get("tab");

  return (
    <nav
      aria-label="Main navigation"
      className="fixed bottom-0 left-0 top-[60px] z-40 hidden w-60 flex-col overflow-y-auto border-r border-pd-line bg-white px-3 pb-4 pt-2 lg:flex"
    >
      <RoleNavMenu config={config} pathname={pathname} tab={tab} badges={badges} />

      <button
        type="button"
        onClick={onLogout}
        className="mt-auto flex w-full items-center gap-3 rounded-[10px] px-3 py-2.5 text-left text-sm font-medium text-pd-ink2 transition-colors duration-150 hover:bg-pd-bg"
      >
        <LogOut size={20} strokeWidth={2} />
        <span>Log out</span>
      </button>
    </nav>
  );
}

/** Desktop side navigation for Parent and Teacher (phones use RoleBottomNav). */
export default function RoleSidebar(props: RoleSidebarProps) {
  return (
    <Suspense fallback={null}>
      <SidebarInner {...props} />
    </Suspense>
  );
}
