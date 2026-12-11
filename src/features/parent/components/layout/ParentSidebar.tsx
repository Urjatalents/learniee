"use client";

import RoleSidebar from "@/features/shared/components/nav/RoleSidebar";
import { PARENT_NAV_CONFIG } from "@/features/parent/components/layout/parentNav";

interface ParentSidebarProps {
  onLogout: () => void;
  /** Optional live counts by nav id. */
  badges?: Partial<Record<string, number>>;
}

export default function ParentSidebar({ onLogout, badges }: ParentSidebarProps) {
  return <RoleSidebar config={PARENT_NAV_CONFIG} onLogout={onLogout} badges={badges} />;
}
