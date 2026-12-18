"use client";

import { useEffect, useState } from "react";

import LeaveRequestCard from "@/features/admin/components/LeaveRequestCard";
import ParentLeavePanel from "@/features/admin/components/ParentLeavePanel";
import {
  AdminEmptyState,
  AdminErrorNote,
  AdminHead,
  AdminLoadingState,
  AdminPillTabs,
  AdminStack,
} from "@/features/admin/components/ui/design";
import { AdminQueue, type AdminQueueItem } from "@/features/admin/components/ui/queue";
import { useAdminLeaveRequests } from "@/features/admin/hooks/useLeaveRequests";
import { formatLeaveRange } from "@/features/admin/utils/leaveDates";
import { usePdToast } from "@/features/parent/components/courses/usePdToast";
import { displayName } from "@/features/shared/utils/displayName";

type View = "pending" | "all";
type Audience = "teachers" | "parents";

export default function AdminLeaveRequestsPage() {
  const [audience, setAudience] = useState<Audience>("teachers");

  // Notification links open the Parents tab ("?tab=parents").
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("tab") === "parents") setAudience("parents");
  }, []);

  return (
    <AdminStack>
      <AdminHead
        crumbs={[{ label: "Overview", href: "/admin" }, { label: "Classes and safety" }]}
        title="Leave requests"
        description="Approve or reject teacher and student leave. Approving moves the affected classes to new slots."
      />

      <AdminPillTabs
        label="Who the leave is for"
        value={audience}
        onChange={setAudience}
        tabs={[
          { value: "teachers", label: "Teachers" },
          { value: "parents", label: "Students (parents)" },
        ]}
      />

      {audience === "teachers" ? <TeacherLeavePanel /> : <ParentLeavePanel />}
    </AdminStack>
  );
}

function TeacherLeavePanel() {
  // Data: GET /api/admin/leave-requests (every request, with the "if approved"
  // impact on pending ones), decisions: PATCH /api/admin/leave-requests/[requestId]
  // (verified Admin auth, live refresh). Approving moves or excuses the
  // teacher's classes inside the leave.
  const { requests, loading, error, busyId, approve, reject } = useAdminLeaveRequests();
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

  const queueItems: AdminQueueItem[] = pending.map((request) => {
    const name = displayName(request.teacher);

    return {
      id: request.id,
      group: request.isEmergency ? "Emergency" : "Planned",
      date: request.createdAt,
      searchText: [
        name,
        request.teacher.email,
        request.reason,
        formatLeaveRange(request.startDate, request.endDate),
      ].join(" "),
      render: ({ open, onToggle, waitingTag }) => (
        <LeaveRequestCard
          request={request}
          open={open}
          onToggle={onToggle}
          waitingTag={waitingTag}
          busy={busyId === request.id}
          onApprove={(id, override) => void onApprove(id, override)}
          onReject={(id, reason) => void onReject(id, reason)}
        />
      ),
    };
  });

  return (
    <>
      <AdminPillTabs
        label="Leave status"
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
        <AdminLoadingState message="Loading leave requests…" />
      ) : view === "pending" ? (
        pending.length === 0 ? (
          <AdminEmptyState message="Nothing waiting on your approval." />
        ) : (
          <AdminQueue
            items={queueItems}
            searchPlaceholder="Filter by teacher, reason or dates"
          />
        )
      ) : requests.length === 0 ? (
        <AdminEmptyState message="No leave requests yet." />
      ) : (
        <div className="flex flex-col gap-2.5">
          {requests.map((request) => (
            <LeaveRequestCard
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
