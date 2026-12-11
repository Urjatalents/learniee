"use client";

import RoleSidebar from "@/features/shared/components/nav/RoleSidebar";
import { TEACHER_NAV_CONFIG } from "@/features/teacher/components/layout/teacherNav";

interface TeacherSidebarProps {
  onLogout: () => void;
  /** Live counts by nav id. */
  badges?: Partial<Record<string, number>>;
}

/** Desktop side navigation (phones and tablets use TeacherBottomNav instead). */
export default function TeacherSidebar({ onLogout, badges }: TeacherSidebarProps) {
  return <RoleSidebar config={TEACHER_NAV_CONFIG} onLogout={onLogout} badges={badges} />;
}
