"use client";

import { useMemo, useState } from "react";
import { ArrowUpRight, FileText, Plus } from "lucide-react";

import ErrorBanner from "@/features/shared/components/ErrorBanner";
import PdDialog from "@/features/shared/components/PdDialog";
import PdField from "@/features/parent/components/account/PdField";
import {
  PD_BTN_DTXT_SM,
  PD_BTN_PRI,
  PD_BTN_PRI_SM,
  PD_BTN_SEC,
  PD_BTN_SEC_SM,
  PD_INPUT,
  PdEmpty,
} from "@/features/parent/components/courses/pdUi";
import { useResourcesOverview, type ResourceOverviewItem } from "@/features/teacher/hooks/useResourcesOverview";
import { ConfirmDialog, TD_ROW, TD_TEXTAREA, dShort, useNotice } from "./TeacherUi";

/** One row per share: a group resource has one copy per student, tied by `groupShareId`. */
function dedupeGroupShares(items: ResourceOverviewItem[]) {
  const seen = new Set<string>();

  return items.filter((r) => {
    const key = r.groupShareId ?? r.id;

    if (seen.has(key)) return false;

    seen.add(key);

    return true;
  });
}

function ShareDialog({
  onClose,
  onShare,
}: {
  onClose: () => void;
  onShare: (input: { title: string; description: string; link: string; file: File | null }) => Promise<{ ok: boolean; message?: string }>;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [link, setLink] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (title.trim().length < 3) return setError("Add a title.");
    if (!file && !link.trim()) return setError("Add a file or a link.");
    if (!file && !/^https?:\/\//i.test(link.trim())) return setError("The link must start with http:// or https://");

    setBusy(true);
    setError("");

    const result = await onShare({ title: title.trim(), description: description.trim(), link, file });

    setBusy(false);

    if (result.ok) onClose();
    else setError(result.message ?? "Failed to share resource.");
  }

  return (
    <PdDialog
      title="Share a resource with the group"
      onClose={onClose}
      footer={
        <>
          <button type="button" className={PD_BTN_SEC} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="button" className={PD_BTN_PRI} onClick={submit} disabled={busy}>
            {busy ? "Sharing…" : "Share with everyone"}
          </button>
        </>
      }
    >
      <PdField id="grs-title" label="Title">
        <input id="grs-title" className={PD_INPUT} maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} />
      </PdField>
      <PdField id="grs-desc" label="Description (optional)">
        <textarea id="grs-desc" className={TD_TEXTAREA} maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
      </PdField>
      <PdField id="grs-link" label="Link (optional)">
        <input id="grs-link" className={PD_INPUT} placeholder="https://" value={link} onChange={(e) => setLink(e.target.value)} />
      </PdField>
      <PdField id="grs-file" label="File (optional)" hint="A file takes priority over a link.">
        <input
          id="grs-file"
          type="file"
          className="text-sm text-pd-ink2 file:mr-3 file:rounded-[10px] file:border-0 file:bg-pd-b50 file:px-3 file:py-2 file:text-[13px] file:font-semibold file:text-pd-brand-d"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </PdField>
      {error && (
        <span role="alert" className="text-xs font-bold text-pd-red">
          {error}
        </span>
      )}
    </PdDialog>
  );
}

/**
 * Group class > Resources: share a file or link once and every student in the
 * group gets it (the server fans one POST out to all enrollments of the group).
 */
export default function GroupResourcesPanel({
  courseId,
  anyEnrollmentId,
  studentCount,
}: {
  courseId: string;
  /** Any student's enrollment of this group: the server shares to the whole group from it. */
  anyEnrollmentId: string;
  studentCount: number;
}) {
  const { resources, loading, error, share, remove } = useResourcesOverview();
  const [sharing, setSharing] = useState(false);
  const [deleting, setDeleting] = useState<ResourceOverviewItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const notice = useNotice();

  const rows = useMemo(
    () => dedupeGroupShares(resources.filter((r) => r.courseId === courseId)),
    [resources, courseId],
  );

  async function confirmDelete() {
    if (!deleting) return;

    setBusy(true);
    setDeleteError("");

    const result = await remove(deleting.id);

    setBusy(false);

    if (result.ok) {
      setDeleting(null);
      notice.show("Resource deleted for the whole group");
    } else {
      setDeleteError(result.message ?? "Failed to delete resource.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-pd-ink3">
          Share once and every student in this group gets it. Parents are notified.
        </p>
        <button
          type="button"
          className={`${PD_BTN_PRI_SM} disabled:opacity-50`}
          disabled={studentCount === 0 || !anyEnrollmentId}
          onClick={() => setSharing(true)}
        >
          <Plus size={14} />
          Share resource
        </button>
      </div>

      {notice.node}
      {error && <ErrorBanner>{error}</ErrorBanner>}

      <div className="overflow-hidden rounded-2xl border border-pd-line bg-white">
        {loading ? (
          <div aria-busy="true" aria-label="Loading" className="h-[120px] animate-pulse bg-[#eeeaf7]" />
        ) : rows.length === 0 ? (
          <PdEmpty icon={FileText} title="Nothing shared yet" text="Files and links you share with this group appear here." />
        ) : (
          rows.map((r) => {
            const isLink = r.type === "LINK";
            const href = isLink ? r.externalUrl : r.fileUrl;

            return (
              <article key={r.groupShareId ?? r.id} className={`${TD_ROW} gap-3.5 py-3.5`}>
                <span
                  className={`grid size-11 shrink-0 place-items-center rounded-xl ${
                    isLink ? "bg-[#e8f1fd] text-[#1d4ed8]" : "bg-pd-b50 text-pd-brand"
                  }`}
                >
                  {isLink ? <ArrowUpRight size={20} /> : <FileText size={20} />}
                </span>

                <div className="min-w-0 flex-1 basis-[200px]">
                  <b className="block text-[15px] font-semibold text-pd-ink">{r.title}</b>
                  <small className="block truncate text-xs text-pd-ink3">{dShort(r.createdAt)}</small>
                  {r.description && <p className="mt-1 line-clamp-2 text-sm text-pd-ink2">{r.description}</p>}
                </div>

                <div className="flex items-center gap-1">
                  {href && (
                    <a href={href} target="_blank" rel="noopener noreferrer" className={PD_BTN_SEC_SM}>
                      Open
                    </a>
                  )}
                  <button
                    type="button"
                    className={PD_BTN_DTXT_SM}
                    onClick={() => {
                      setDeleteError("");
                      setDeleting(r);
                    }}
                  >
                    Delete
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>

      {sharing && (
        <ShareDialog
          onClose={() => setSharing(false)}
          onShare={async (input) => {
            const result = await share({
              enrollmentIds: [anyEnrollmentId],
              title: input.title,
              description: input.description,
              externalUrl: input.link,
              file: input.file,
            });

            if (result.ok) notice.show(result.message ?? "Shared with the group");

            return result;
          }}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title="Delete resource?"
          confirmLabel="Delete"
          danger
          busy={busy}
          error={deleteError}
          onConfirm={confirmDelete}
          onClose={() => setDeleting(null)}
        >
          “{deleting.title}” will be removed for every student in this group.
        </ConfirmDialog>
      )}
    </div>
  );
}
