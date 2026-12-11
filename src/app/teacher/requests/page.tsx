"use client";

import { Suspense } from "react";

import PdHubTabs from "@/features/parent/components/PdHubTabs";
import DemoRequestsTab from "@/features/teacher/components/requests/DemoRequestsTab";
import EnrollmentRequestsTab from "@/features/teacher/components/requests/EnrollmentRequestsTab";

/**
 * Enrollment and demo requests, each its own item in the side menu.
 * Reschedule requests moved to /teacher/reschedule (Leave and Reschedule);
 * the old `?tab=reschedules` link is sent there.
 */
export default function TeacherRequestsHubPage() {
  return (
    <Suspense fallback={null}>
      <PdHubTabs
        title="Enrollment requests"
        subtitle="New enrollments waiting for your answer."
        defaultTab="enrollments"
        asPages
        redirectTabs={{ reschedules: "/teacher/reschedule?tab=reschedule" }}
        tabs={[
          { key: "enrollments", label: "Enrollment requests", content: <EnrollmentRequestsTab /> },
          {
            key: "demos",
            label: "Demo requests",
            heading: { title: "Demo requests", subtitle: "Trial classes parents have booked with you." },
            content: <DemoRequestsTab />,
          },
        ]}
      />
    </Suspense>
  );
}
