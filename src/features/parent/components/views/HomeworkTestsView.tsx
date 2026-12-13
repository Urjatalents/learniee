"use client";

import { useMemo, useState } from "react";
import { ClipboardList } from "lucide-react";

import { useParentHomeworkOverview } from "@/features/parent/hooks/useHomeworkOverview";
import { HomeworkCard } from "@/features/parent/components/homework/ParentHomeworkPanel";
import { GridSkeleton, PdEmpty } from "@/features/parent/components/courses/pdUi";
import ErrorBanner from "@/features/shared/components/ErrorBanner";
import HomeworkGroupedList from "@/features/shared/components/HomeworkGroupedList";
import HomeworkTabs from "@/features/shared/components/HomeworkTabs";
import {
  countHomeworkByTab,
  groupHomework,
  type HomeworkTabKey,
} from "@/features/shared/utils/homeworkGroups";

const EMPTY_TEXT: Record<HomeworkTabKey, string> = {
  pending: "Nothing pending.",
  submitted: "Nothing waiting for the teacher.",
  reviewed: "Nothing reviewed yet.",
};

/** My Classes > Homework tab: one page grouped by course, then child, split into Pending / Submitted / Reviewed. */
export default function HomeworkTestsView() {
  const { homeworks, loading, error, submit, submittingId } = useParentHomeworkOverview();
  const [tab, setTab] = useState<HomeworkTabKey>("pending");

  const counts = useMemo(() => countHomeworkByTab(homeworks), [homeworks]);
  const groups = useMemo(() => groupHomework(homeworks, tab), [homeworks, tab]);

  return (
    <div className="max-w-[820px]">
      <p className="mb-1 mt-[22px] text-[13px] text-pd-ink3">
        See and submit your child&apos;s homework, course by course.
      </p>

      {error && <ErrorBanner spacing={false}>{error}</ErrorBanner>}

      <HomeworkTabs value={tab} counts={counts} onChange={setTab} />

      {loading ? (
        <GridSkeleton count={3} height={64} />
      ) : groups.length === 0 ? (
        <div className="rounded-2xl border border-pd-line bg-white">
          <PdEmpty
            icon={ClipboardList}
            title={homeworks.length === 0 ? "No homework yet" : EMPTY_TEXT[tab]}
            text={
              homeworks.length === 0
                ? "It appears here once a teacher assigns it."
                : "Check the other tabs for the rest."
            }
          />
        </div>
      ) : (
        <HomeworkGroupedList
          groups={groups}
          emptyText={EMPTY_TEXT[tab]}
          renderItem={(hw) => (
            <HomeworkCard
              homework={hw}
              submitting={submittingId === hw.id}
              onSubmit={(file, note) => submit(hw.id, file, note)}
            />
          )}
        />
      )}
    </div>
  );
}
