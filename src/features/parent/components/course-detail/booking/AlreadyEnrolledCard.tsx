"use client";

import Link from "next/link";
import { RefreshCw } from "lucide-react";

interface Props {
  enrollmentId: string;
  childName: string;
  /** ACTIVE → can renew; anything else is still waiting for approval. */
  status: string;
  /** Group class: send the parent to the Group classes page instead. */
  isGroup?: boolean;
}

/**
 * Shown instead of the enroll steps when the chosen child already has an
 * open enrollment in this course: a second one is refused by the server, so
 * the parent is sent to Renew instead.
 */
export default function AlreadyEnrolledCard({ enrollmentId, childName, status, isGroup = false }: Props) {
  const active = status === "ACTIVE";
  const href = isGroup ? "/parent/group-classes" : `/parent/my-classes/${enrollmentId}`;

  return (
    <div className="rounded-2xl bg-violet-50 px-4 py-4 text-center">
      <p className="text-sm font-bold text-gray-800">
        {childName} is already enrolled in this course
      </p>
      <p className="mt-1 text-xs text-gray-500">
        {active
          ? "To keep the classes going, renew the current plan instead of enrolling again."
          : "This enrollment is waiting for approval. You can follow it in My classes."}
      </p>
      <Link
        href={href}
        className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-full bg-brand-dark px-4 py-2.5 text-sm font-bold text-white transition-colors"
      >
        {active && !isGroup && <RefreshCw size={14} />}
        {isGroup ? "Go to group classes" : active ? "Renew" : "View enrollment"}
      </Link>
    </div>
  );
}
