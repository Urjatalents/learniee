"use client";

import { PD_BTN_SEC } from "@/features/parent/components/courses/pdUi";

/** Centered "Show more" button under a paged grid. Renders nothing when there is no more. */
export default function ShowMoreButton({
  remaining,
  onClick,
}: {
  remaining: number;
  onClick: () => void;
}) {
  if (remaining <= 0) return null;

  return (
    <div className="mt-5 flex justify-center">
      <button type="button" onClick={onClick} className={PD_BTN_SEC}>
        Show more ({remaining} left)
      </button>
    </div>
  );
}
