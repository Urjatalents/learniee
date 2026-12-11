"use client";

import { Suspense } from "react";

import PdHubTabs from "@/features/parent/components/PdHubTabs";
import TeacherScheduleTab from "@/features/teacher/components/calendar/TeacherScheduleTab";
import AvailabilityView from "@/features/teacher/components/views/AvailabilityView";

/** Calendar and Availability (each its own menu item). Leave moved to /teacher/reschedule. */
export default function TeacherCalendarHubPage() {
  return (
    <Suspense fallback={null}>
      <PdHubTabs
        title="Calendar"
        subtitle="Your classes and demos. All times are IST."
        defaultTab="schedule"
        asPages
        redirectTabs={{ leave: "/teacher/reschedule?tab=leave" }}
        tabs={[
          { key: "schedule", label: "Calendar", content: <TeacherScheduleTab /> },
          {
            key: "availability",
            label: "Availability",
            heading: { title: "Availability", subtitle: "The weekly hours parents can book you. All times are IST." },
            content: (
              <div className="mt-5 rounded-2xl border border-pd-line bg-white">
                <AvailabilityView />
              </div>
            ),
          },
        ]}
      />
    </Suspense>
  );
}
