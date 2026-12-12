import { Tag } from "@/features/parent/components/home/HomeBits";

export type HomeworkState = "PENDING" | "OVERDUE" | "SUBMITTED" | "REVIEWED";

export function homeworkState(
  submissionStatus: string | null | undefined,
  dueDate: string | null,
  now: number,
): HomeworkState {
  if (submissionStatus === "REVIEWED") return "REVIEWED";
  if (submissionStatus === "SUBMITTED") return "SUBMITTED";
  // Due dates are calendar days: overdue only once that day has passed.
  if (dueDate && new Date(dueDate).getTime() + 24 * 60 * 60 * 1000 < now) return "OVERDUE";

  return "PENDING";
}

export function HomeworkStateTag({ state, submittedLabel }: { state: HomeworkState; submittedLabel: string }) {
  if (state === "SUBMITTED") return <Tag tone="amber">{submittedLabel}</Tag>;
  if (state === "REVIEWED") return <Tag tone="green">Reviewed</Tag>;
  if (state === "OVERDUE") return <Tag tone="red">Overdue</Tag>;

  return <Tag tone="gray">Not submitted</Tag>;
}
