"use client";

import { Suspense } from "react";
import Link from "next/link";
import { CalendarOff } from "lucide-react";

import { PD_BTN_PRI } from "@/features/parent/components/courses/pdUi";
import PdHubTabs from "@/features/parent/components/PdHubTabs";
import CalendarView from "@/features/parent/components/views/CalendarView";

/**
 * Calendar only. Reschedule and Leave moved to /parent/reschedule
 * (Leave and Reschedule); the old `?tab=` links are sent there.
 */
export default function ParentCalendarHubPage() {
  return (
    <Suspense fallback={null}>
      <PdHubTabs
        title="Calendar"
        subtitle="Tap a day to see its classes. Pick a child to see only theirs."
        defaultTab="schedule"
        redirectTabs={{
          reschedule: "/parent/reschedule?tab=reschedule",
          leave: "/parent/reschedule?tab=leave",
        }}
        action={
          <Link href="/parent/reschedule?tab=leave" className={PD_BTN_PRI}>
            <CalendarOff size={16} />
            Request leave
          </Link>
        }
        tabs={[{ key: "schedule", label: "Calendar", standalone: true, content: <CalendarView /> }]}
      />
    </Suspense>
  );
}
