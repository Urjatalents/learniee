"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { useParentEnrollments } from "@/features/parent/hooks/useEnrollments";
import ClassDetail from "@/features/parent/components/my-classes/ClassDetail";
import EnrollmentStatusCard from "@/features/parent/components/enrollments/EnrollmentStatusCard";
import { parseClassTab, usesClassView } from "@/features/parent/utils/classView";
import { parentClassListHref } from "@/features/parent/utils/classHref";
import ErrorBanner from "@/features/shared/components/ErrorBanner";

interface Props {
  enrollmentId: string;
  /** Raw `?tab=` value from the URL. */
  tab?: string | string[];
  /** Opened from the Group classes menu: stay under Group classes. */
  isGroupRoute?: boolean;
}

/**
 * One course's page (Part 2C), shared by `/parent/my-classes/[id]` and
 * `/parent/group-classes/[id]` so a group class opens without leaving
 * the Group classes section. Cycle-model enrollments get the full
 * class page; a legacy enrollment (or one not active yet) shows its
 * old status card here, so any old link that lands on this URL
 * still works.
 */
export default function ParentClassPage({ enrollmentId, tab, isGroupRoute = false }: Props) {
  const { enrollments, loading, error, respondToRevision } = useParentEnrollments(
    "/api/parent/my-classes",
  );
  const enrollment = enrollments.find((e) => e.id === enrollmentId);

  const backHref = parentClassListHref(isGroupRoute);
  const backLabel = isGroupRoute ? "Back to Group classes" : "Back to My Classes";

  const backLink = (
    <Link
      href={backHref}
      className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 mb-4"
    >
      <ArrowLeft size={14} /> {backLabel}
    </Link>
  );

  return (
    <div className="p-4 sm:p-8 max-w-5xl mx-auto">
      {loading ? (
        <>
          {backLink}
          <p className="text-gray-500">Loading your class…</p>
        </>
      ) : !enrollment ? (
        <>
          {backLink}
          <ErrorBanner>{error || "We couldn't find this enrollment."}</ErrorBanner>
        </>
      ) : usesClassView(enrollment) ? (
        <ClassDetail
          enrollmentId={enrollment.id}
          initialTab={parseClassTab(tab)}
          backHref={backHref}
          backLabel={backLabel}
        />
      ) : (
        <>
          {backLink}
          <EnrollmentStatusCard
            enrollment={enrollment}
            onConfirmRevision={(id) => respondToRevision(id, "CONFIRM")}
            onDeclineRevision={(id) => respondToRevision(id, "DECLINE")}
          />
        </>
      )}
    </div>
  );
}
