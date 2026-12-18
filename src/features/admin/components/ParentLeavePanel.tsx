"use client";

import { useState } from "react";

import ParentLeaveCard from "@/features/admin/components/ParentLeaveCard";
import { AdminEmptyState, AdminErrorNote, AdminLoadingState, AdminPillTabs } from "@/features/admin/components/ui/design";
import { AdminQueue, type AdminQueueItem } from "@/features/admin/components/ui/queue";
import { useAdminParentLeaves } from "@/features/admin/hooks/useParentLeaves";
import { formatLeaveRange } from "@/features/admin/utils/leaveDates";
import { usePdToast } from "@/features/parent/components/courses/usePdToast";

type View = "pending" | "all";

/** Admin → Leave requests → Parents: approve or reject a parent's leave for a child. */
export default function ParentLeavePanel() {
  // Data: GET /api/admin/parent-leaves (with the "if approved" impact on pending
  // ones), decisions: PATCH /api/admin/parent-leaves/[leaveId] (verified Admin auth).
  const { requests, loading, error, busyId, approve, reject } = useAdminParentLeaves();
  const [view, setView] = useState<View>("pending");
  const [openId, setOpenId] = useState<string | null>(null);
  const { toast, toastNode } = usePdToast();

  const pending = requests.filter((r) => r.status === "PENDING");

  async function onApprove(id: string, override = false) {
    if (await approve(id, override)) toast(override ? "Leave approved with override" : "Leave approved");
  }

  async function onReject(id: string, reason?: string) {
    if (await reject(id, reason)) toast("Leave rejected");
  }

  const queueItems: AdminQueueItem[] = pending.map((request) => ({
    id: request.id,
    group: request.isEmergency ? "Emergency" : "Planned",
    date: request.createdAt,
    searchText: [
      request.parent.firstName,
      request.parent.lastName,
      request.parent.email,
      request.student.firstName,
      request.reason,
      formatLeaveRange(request.startDate, request.endDate),
    ].join(" "),
    render: ({ open, onToggle, waitingTag }) => (
      <ParentLeaveCard
        request={request}
        open={open}
        onToggle={onToggle}
        waitingTag={waitingTag}
        busy={busyId === request.id}
        onApprove={(id, override) => void onApprove(id, override)}
        onReject={(id, reason) => void onReject(id, reason)}
      />
    ),
  }));

  return (
    <>
      <AdminPillTabs
        label="Student leave status"
        value={view}
        onChange={(next) => {
          setView(next);
          setOpenId(null);
        }}
        tabs={[
          { value: "pending", label: "Pending", count: pending.length },
          { value: "all", label: "All history" },
        ]}
      />

      <AdminErrorNote>{error}</AdminErrorNote>

      {loading ? (
        <AdminLoadingState message="Loading student leave requests…" />
      ) : view === "pending" ? (
        pending.length === 0 ? (
          <AdminEmptyState message="Nothing waiting on your approval." />
        ) : (
          <AdminQueue items={queueItems} searchPlaceholder="Filter by parent, student, reason or dates" />
        )
      ) : requests.length === 0 ? (
        <AdminEmptyState message="No student leave requests yet." />
      ) : (
        <div className="flex flex-col gap-2.5">
          {requests.map((request) => (
            <ParentLeaveCard
              key={request.id}
              request={request}
              open={openId === request.id}
              onToggle={() => setOpenId(openId === request.id ? null : request.id)}
              busy={busyId === request.id}
              onApprove={(id, override) => void onApprove(id, override)}
              onReject={(id, reason) => void onReject(id, reason)}
            />
          ))}
        </div>
      )}

      {toastNode}
    </>
  );
}
