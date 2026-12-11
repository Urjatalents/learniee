"use client";

import RoleBottomNav from "@/features/shared/components/nav/RoleBottomNav";
import { TEACHER_NAV_CONFIG } from "@/features/teacher/components/layout/teacherNav";

interface TeacherBottomNavProps {
  onLogout: () => void;
  badges?: Partial<Record<string, number>>;
}

/** Phone / tablet navigation: 4 main items + an "All screens" sheet. */
export default function TeacherBottomNav({ onLogout, badges }: TeacherBottomNavProps) {
  return <RoleBottomNav config={TEACHER_NAV_CONFIG} onLogout={onLogout} badges={badges} />;
}
