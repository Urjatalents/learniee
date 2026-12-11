"use client";

import RoleBottomNav from "@/features/shared/components/nav/RoleBottomNav";
import { PARENT_NAV_CONFIG } from "@/features/parent/components/layout/parentNav";

interface ParentBottomNavProps {
  onLogout: () => void;
  badges?: Partial<Record<string, number>>;
}

export default function ParentBottomNav({ onLogout, badges }: ParentBottomNavProps) {
  return <RoleBottomNav config={PARENT_NAV_CONFIG} onLogout={onLogout} badges={badges} />;
}
