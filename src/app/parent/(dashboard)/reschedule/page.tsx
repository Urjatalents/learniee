"use client";

import { Suspense } from "react";
import Link from "next/link";
import { RefreshCw } from "lucide-react";

import { PD_BTN_PRI } from "@/features/parent/components/courses/pdUi";
import PdHubTabs from "@/features/parent/components/PdHubTabs";
import ParentLeaveTab from "@/features/parent/components/calendar/ParentLeaveTab";
import RescheduleView from "@/features/parent/components/views/RescheduleView";

const TITLE = "Leave and Reschedule";

/** Leave and Reschedule: reschedule requests and a child's leave, two tabs. "?new=1" opens the reschedule dialog. */
export default function ParentLeaveReschedulePage() {
  return (
    <Suspense fallback={null}>
      <PdHubTabs
        title={TITLE}
        subtitle="Tell us when your child can't attend. Leave needs Admin approval; classes move once it's approved."
        defaultTab="reschedule"
        tabs={[
          {
            key: "reschedule",
            label: "Reschedule",
            heading: {
              title: TITLE,
              subtitle: "Move a class to a new time. The other side always approves first.",
              action: (
                <Link href="/parent/reschedule?tab=reschedule&new=1" scroll={false} className={PD_BTN_PRI}>
                  <RefreshCw size={16} />
                  Request a reschedule
                </Link>
              ),
            },
            content: <RescheduleView />,
          },
          { key: "leave", label: "Leave", content: <ParentLeaveTab /> },
        ]}
      />
    </Suspense>
  );
}
