"use client";

import { useEffect, useRef, useState } from "react";
import { useAutoRefresh } from "@/features/shared/hooks/useAutoRefresh";
import { isBackgroundRefresh } from "@/lib/refreshBus";

export type InvoiceType =
  | "ENROLLMENT_PAYMENT"
  | "DEMO_BOOKING_PAYMENT"
  | "WALLET_TOPUP"
  | "DEMO_COUPON_PURCHASE"
  | "CYCLE_RENEWAL_PAYMENT"
  | "COMMUNITY_PAYMENT";

export interface InvoiceView {
  id: string;
  invoiceNumber: string;
  type: InvoiceType;
  amount: number;
  currency: string;
  description: string;
  referenceType: string;
  referenceId: string;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  issuedAt: string;
  createdAt: string;
  /** Only present on the single-invoice detail view (`GET /api/parent/invoices/[invoiceId]`), not the list. */
  billTo?: {
    name: string;
    email: string;
    phone: string;
    addressLines: string[];
  };
}

const PAGE_SIZE = 50;

/**
 * Backs `/parent/payments` - the logged-in parent's own invoices, loaded
 * 50 at a time. `loadMore()` appends the next 50; a background refresh
 * re-fetches as many rows as are already on screen so the list does not
 * jump back to the first page.
 */
export function useInvoices() {
  const [invoices, setInvoices] = useState<InvoiceView[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const loadedCount = useRef(0);

  useEffect(() => {
    load();
  }, []);

  useAutoRefresh(() => load(), { paths: ["/api/parent/invoices"] });

  async function load() {
    try {
      if (!isBackgroundRefresh()) setLoading(true);
      const limit = Math.min(Math.max(PAGE_SIZE, loadedCount.current), 200);
      const res = await fetch(`/api/parent/invoices?limit=${limit}`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to fetch your invoices");
      }

      loadedCount.current = data.invoices.length;
      setInvoices(data.invoices);
      setNextCursor(data.nextCursor ?? null);
    } catch (err) {
      console.error(err);
      setError("Unable to load your invoices.");
    } finally {
      setLoading(false);
    }
  }

  async function loadMore() {
    if (!nextCursor || loadingMore) return;

    try {
      setLoadingMore(true);
      const res = await fetch(
        `/api/parent/invoices?limit=${PAGE_SIZE}&cursor=${encodeURIComponent(nextCursor)}`,
      );
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to fetch more invoices");
      }

      loadedCount.current += data.invoices.length;
      setInvoices((current) => [...current, ...data.invoices]);
      setNextCursor(data.nextCursor ?? null);
    } catch (err) {
      console.error(err);
      setError("Unable to load more invoices.");
    } finally {
      setLoadingMore(false);
    }
  }

  return {
    invoices,
    loading,
    error,
    reload: load,
    hasMore: nextCursor !== null,
    loadingMore,
    loadMore,
  };
}
