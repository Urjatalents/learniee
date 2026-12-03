"use client";

import { useEffect, useMemo, useState } from "react";
import { matchesSearch } from "@/lib/search";
import { useAutoRefresh } from "@/features/shared/hooks/useAutoRefresh";
import { isBackgroundRefresh } from "@/lib/refreshBus";

export interface ParentDirectoryRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  city: string | null;
  country: string | null;
  onboardingComplete: boolean;
  studentsCount: number;
  activeEnrollmentsCount: number;
  walletBalance: number;
  createdAt: string;
}

export interface ParentDirectorySummary {
  total: number;
  onboarding: { completed: number; inProgress: number };
  withActiveClasses: number;
}

export function useParentDirectory() {
  const [parents, setParents] = useState<ParentDirectoryRow[]>([]);
  const [summary, setSummary] = useState<ParentDirectorySummary | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    load();
  }, []);

  useAutoRefresh(() => load(), { paths: ["/api/admin/directory/parents"] });

  async function load() {
    try {
      if (!isBackgroundRefresh()) setLoading(true);
      setError("");

      const res = await fetch("/api/admin/directory/parents");
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to fetch parent directory");
      }

      setParents(data.parents);
      setSummary(data.summary);
    } catch (err) {
      console.error(err);
      setError(err instanceof Error ? err.message : "Unable to load parents.");
    } finally {
      setLoading(false);
    }
  }

  const filtered = useMemo(
    () =>
      parents.filter((p) =>
        matchesSearch(search, p.name, p.email, p.city),
      ),
    [parents, search],
  );

  return { parents: filtered, summary, search, setSearch, loading, error, reload: load };
}
