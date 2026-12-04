"use client";

import { useState } from "react";

import PhoneLinkDialog from "@/features/admin/components/PhoneLinkDialog";
import PhoneLinksTable from "@/features/admin/components/PhoneLinksTable";
import {
  AdminErrorNote,
  AdminHead,
  AdminLoadingState,
  AdminPagination,
  AdminPillTabs,
  AdminSearchBox,
  AdminStack,
  AdminStats,
} from "@/features/admin/components/ui/design";
import { usePhoneLinks } from "@/features/admin/hooks/usePhoneLinks";
import type { PhoneLinkRow } from "@/features/admin/types/phoneLinks";
import { usePdToast } from "@/features/parent/components/courses/usePdToast";

const PAGE_SIZE = 50;

/**
 * Admin "Phone & email links": which phone numbers and emails belong to which
 * account, where the login link and the account disagree, and the tools to
 * correct a link. Data: GET/POST /api/admin/phone-links (verified Admin
 * auth), see `phoneLinks.service.ts`. Re-fetches on the realtime feed.
 */
export default function AdminPhoneLinksPage() {
  const { rows, visible, summary, counts, loading, loadError, search, setSearch, tab, setTab, run } =
    usePhoneLinks();
  const { toast, toastNode } = usePdToast();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const totalPages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  const pageRows = visible.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
  // Read from the live list so the dialog never shows stale data after a refresh.
  const selected: PhoneLinkRow | null = rows.find((r) => r.key === selectedKey) ?? null;

  return (
    <AdminStack>
      <AdminHead
        crumbs={[{ label: "Overview", href: "/admin" }, { label: "People" }]}
        title="Phone & email links"
        description="Every phone number and email, and the account each one belongs to. Fix a link that points at the wrong account. Every change is logged."
      />

      <AdminStats
        items={[
          { label: "Numbers linked", value: summary.linked },
          { label: "Verified by SMS", value: summary.verified },
          { label: "Need attention", value: summary.withProblems },
          { label: "Accounts not linked", value: summary.unlinked },
        ]}
      />

      <AdminPillTabs
        label="Phone link views"
        value={tab}
        onChange={(next) => {
          setTab(next);
          setPage(1);
        }}
        tabs={[
          { value: "attention", label: "Needs attention", count: counts.attention },
          { value: "all", label: "All", count: counts.all },
          { value: "unlinked", label: "Not linked", count: counts.unlinked },
          { value: "unverified", label: "Not verified", count: counts.unverified },
        ]}
      />

      {/* A row wrapper: directly in the column stack, the box's 280px flex-basis
          becomes its height and leaves a large gap above the table. */}
      <div className="flex">
        <AdminSearchBox
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
          placeholder="Search by name, email, phone or role"
        />
      </div>

      <AdminErrorNote>{loadError}</AdminErrorNote>

      {loading ? (
        <AdminLoadingState message="Loading phone links…" />
      ) : (
        <>
          <PhoneLinksTable rows={pageRows} onManage={(row) => setSelectedKey(row.key)} />
          <AdminPagination page={current} totalPages={totalPages} onChange={setPage} />
        </>
      )}

      {selected && (
        <PhoneLinkDialog
          // A new key remounts the dialog, so its form state never carries over.
          key={selected.key}
          row={selected}
          unlinkedAccounts={rows.filter((r) => !r.linkId && r.account)}
          onClose={() => setSelectedKey(null)}
          onRun={async (input) => {
            const message = await run(input);
            if (!message) toast("Phone link updated");

            return message;
          }}
        />
      )}

      {toastNode}
    </AdminStack>
  );
}
