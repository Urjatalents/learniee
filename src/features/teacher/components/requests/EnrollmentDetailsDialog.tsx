"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { PD_BTN_PRI, PD_BTN_SEC } from "@/features/parent/components/courses/pdUi";
import EnrollmentDetailsView from "@/features/shared/components/EnrollmentDetailsView";
import PdDialog from "@/features/shared/components/PdDialog";
import type { EnrollmentDetails } from "@/features/teacher/server/enrollmentDetails.service";

/** "View details" on an enrollment request: class dates, child and enrollment info. */
export default function EnrollmentDetailsDialog({
  enrollmentId,
  onClose,
}: {
  enrollmentId: string;
  onClose: () => void;
}) {
  const [details, setDetails] = useState<EnrollmentDetails | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        const res = await fetch(`/api/teacher/enrollments/${enrollmentId}/details`, {
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await res.json();

        if (!res.ok) throw new Error(data.error || "Failed to load the details.");

        setDetails(data.details);
      } catch (err) {
        if (controller.signal.aborted) return;
        console.error(err);
        setError("We couldn’t load the details. Close this and try again.");
      }
    }

    load();

    return () => controller.abort();
  }, [enrollmentId]);

  return (
    <PdDialog
      title="Enrollment details"
      wide
      onClose={onClose}
      footer={
        <>
          {details?.chatRoomId && (
            <Link href={`/teacher/chat/${details.chatRoomId}`} className={PD_BTN_SEC}>
              Chat with parent
            </Link>
          )}
          <button type="button" className={PD_BTN_PRI} onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      {error ? (
        <p role="alert" className="font-semibold text-pd-red">
          {error}
        </p>
      ) : !details ? (
        <p className="text-pd-ink3">Loading…</p>
      ) : (
        <EnrollmentDetailsView details={details} />
      )}
    </PdDialog>
  );
}
