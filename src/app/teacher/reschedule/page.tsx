"use client";

import { Suspense } from "react";

import PdHubTabs from "@/features/parent/components/PdHubTabs";
import TeacherLeaveTab from "@/features/teacher/components/calendar/TeacherLeaveTab";
import RescheduleRequestsTab from "@/features/teacher/components/requests/RescheduleRequestsTab";
import { useTeacherRequestCount } from "@/features/teacher/hooks/useTeacherRequestCount";

/** Leave and Reschedule: reschedule requests and the teacher's time off, two tabs. */
export default function TeacherLeaveReschedulePage() {
  const { reschedules } = useTeacherRequestCount();

  return (
    <Suspense fallback={null}>
      <PdHubTabs
        title="Leave and Reschedule"
        subtitle="Move a class to a new time, or ask for time off. All times are IST."
        defaultTab="reschedule"
        redirectTabs={{ reschedules: "/teacher/reschedule?tab=reschedule" }}
        tabs={[
          { key: "reschedule", label: "Reschedule", badge: reschedules, content: <RescheduleRequestsTab /> },
          { key: "leave", label: "Leave", content: <TeacherLeaveTab /> },
        ]}
      />
    </Suspense>
  );
}
