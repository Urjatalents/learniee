"use client";

import { useEffect, useRef } from "react";

import { PD_BTN_SEC } from "@/features/parent/components/courses/pdUi";

/**
 * Loads the next page by itself when the bottom of a paged grid scrolls into
 * view. The button stays as a fallback (no IntersectionObserver, or a tap
 * is preferred). Renders nothing when there is no more.
 */
export default function ShowMoreButton({
  remaining,
  onClick,
}: {
  remaining: number;
  onClick: () => void;
}) {
  const sentinel = useRef<HTMLDivElement | null>(null);
  const onClickRef = useRef(onClick);

  useEffect(() => {
    onClickRef.current = onClick;
  }, [onClick]);

  // `remaining` changes after every page, which re-creates the observer so a
  // sentinel that is still on screen loads the following page too.
  useEffect(() => {
    const node = sentinel.current;
    if (!node || remaining <= 0 || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) onClickRef.current();
      },
      { rootMargin: "400px 0px" },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [remaining]);

  if (remaining <= 0) return null;

  return (
    <div ref={sentinel} className="mt-5 flex flex-col items-center gap-2">
      <p className="text-xs text-gray-400" aria-live="polite">
        Loading more…
      </p>
      <button type="button" onClick={onClick} className={PD_BTN_SEC}>
        Show more ({remaining} left)
      </button>
    </div>
  );
}
