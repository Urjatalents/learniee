"use client";

import RenewalPanel from "@/features/parent/components/enrollments/RenewalPanel";

import { KidAvatar, Section, kcStyle } from "./HomeBits";
import { kidColor, type LearnerFilter } from "./homeLogic";
import type { HomeData } from "./homeTypes";

/**
 * "Time to renew" on the Parent home: the same Renew card as the class page,
 * for every running class whose renewal window is open (group classes
 * included), so a parent can renew without opening My classes first.
 * The card hides itself when a class can't be renewed yet (for example a
 * group still waiting for its teacher), so nothing misleading shows here.
 */
export default function RenewalNotices({
  data,
  filter,
  onRenewed,
}: {
  data: HomeData;
  filter: LearnerFilter;
  onRenewed: () => void;
}) {
  const due = data.classes.filter(
    (c) => c.status === "enrolled" && c.renewable && (filter === "all" || c.kidId === filter),
  );

  if (due.length === 0) return null;

  return (
    <Section id="home-renewals" title="Time to renew">
      <div className="flex flex-col gap-3">
        {due.map((c) => {
          const kid = data.kids.find((k) => k.id === c.kidId);
          const color = kidColor(data.kids, c.kidId);

          return (
            <div
              key={c.id}
              style={kcStyle(color)}
              className="rounded-[14px] border border-pd-line bg-white p-4"
            >
              <div className="flex items-center gap-3">
                {kid && <KidAvatar name={kid.first} color={color} photoUrl={kid.photo} size="xs" />}
                <p className="min-w-0 truncate text-[13px] font-semibold text-pd-ink">
                  {kid ? `${kid.first} · ` : ""}
                  {c.title}
                </p>
              </div>

              <RenewalPanel
                enrollmentId={c.id}
                className="mt-3"
                onRenewed={onRenewed}
                recap={{ attended: c.done, total: c.total, cyclesCompleted: c.cyclesCompleted }}
              />
            </div>
          );
        })}
      </div>
    </Section>
  );
}
