"use client";

import { useEffect, useMemo, useState } from "react";

import type {
  PhoneLinkAction,
  PhoneLinkRow,
  PhoneLinksSummary,
} from "@/features/admin/types/phoneLinks";
import { useAutoRefresh } from "@/features/shared/hooks/useAutoRefresh";
import { isBackgroundRefresh } from "@/lib/refreshBus";
import { matchesSearch } from "@/lib/search";

export type PhoneLinkTab = "attention" | "all" | "unlinked" | "unverified";

const EMPTY: PhoneLinksSummary = { total: 0, linked: 0, verified: 0, withProblems: 0, unlinked: 0, orphans: 0 };
const API = "/api/admin/phone-links";

const hasProblem = (r: PhoneLinkRow) => r.issues.some((i) => i.severity === "problem");

/** Admin "Phone & email links": the list, search, tabs and the correction calls. */
export function usePhoneLinks() {
  const [rows, setRows] = useState<PhoneLinkRow[]>([]);
  const [summary, setSummary] = useState<PhoneLinksSummary>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<PhoneLinkTab>("attention");

  async function load() {
    if (!isBackgroundRefresh()) setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(API);
      if (!res.ok) throw new Error("Failed to load phone links.");
      const data = await res.json();
      setRows(data.rows);
      setSummary(data.summary);
    } catch (e) {
      setLoadError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  useAutoRefresh(() => load(), { paths: [API] });

  /** Resolves with an error message, or null when the change was saved. */
  async function run(input: PhoneLinkAction): Promise<string | null> {
    try {
      const res = await fetch(API, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return body.error || "Update failed.";
      await load();

      return null;
    } catch {
      return "Update failed. Check your connection and try again.";
    }
  }

  const counts = useMemo(
    () => ({
      attention: rows.filter(hasProblem).length,
      all: rows.length,
      unlinked: rows.filter((r) => !r.linkId).length,
      unverified: rows.filter((r) => r.linkId && !r.verified).length,
    }),
    [rows],
  );

  const visible = useMemo(() => {
    const byTab = rows.filter((r) => {
      if (tab === "attention") return hasProblem(r);
      if (tab === "unlinked") return !r.linkId;
      if (tab === "unverified") return Boolean(r.linkId) && !r.verified;

      return true;
    });

    return byTab.filter((r) =>
      matchesSearch(
        search,
        r.account?.name,
        r.account?.email,
        r.account?.role,
        r.account?.profilePhone,
        r.linkedEmail,
        r.linkedPhone,
      ),
    );
  }, [rows, tab, search]);

  return { rows, visible, summary, counts, loading, loadError, search, setSearch, tab, setTab, run };
}
