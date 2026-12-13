"use client";

import type { ReactNode } from "react";

import type { HomeworkCourseGroup } from "@/features/shared/utils/homeworkGroups";

/** One card per course, students inside it, homework rows under each student. */
export default function HomeworkGroupedList<T extends { id: string }>({
  groups,
  renderItem,
  courseAction,
  emptyText,
}: {
  groups: HomeworkCourseGroup<T>[];
  renderItem: (item: T) => ReactNode;
  courseAction?: (group: HomeworkCourseGroup<T>) => ReactNode;
  emptyText: string;
}) {
  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <section key={group.courseId} className="overflow-hidden rounded-2xl border border-pd-line bg-white">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-pd-line bg-pd-bg px-[18px] py-3">
            <h3 className="min-w-0 flex-1 truncate text-sm font-semibold text-pd-ink">{group.courseTitle}</h3>
            {courseAction?.(group)}
          </header>

          {group.students.length === 0 ? (
            <p className="px-[18px] py-4 text-sm text-pd-ink3">{emptyText}</p>
          ) : (
            group.students.map((student) => (
              <div key={student.studentId} className="border-t border-pd-line first:border-t-0">
                <p className="px-[18px] pb-1 pt-3 text-xs font-semibold uppercase tracking-wide text-pd-ink3">
                  {student.studentName}
                </p>
                {student.items.map((item) => (
                  <div key={item.id} className="px-[18px] py-2.5">
                    {renderItem(item)}
                  </div>
                ))}
              </div>
            ))
          )}
        </section>
      ))}
    </div>
  );
}
