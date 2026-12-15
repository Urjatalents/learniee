"use client";

import { useEffect, useState } from "react";
import { XCircle } from "lucide-react";

import { Modal } from "@/components/ui/modal";
import { PAYMENT_CANCELLED_EVENT } from "@/lib/paymentCancelled";

/** The popup shown whenever a payment is cancelled (same look as the success popup). */
export default function PaymentCancelledHost() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const show = () => setOpen(true);
    window.addEventListener(PAYMENT_CANCELLED_EVENT, show);
    return () => window.removeEventListener(PAYMENT_CANCELLED_EVENT, show);
  }, []);

  if (!open) return null;

  return (
    <Modal
      onClose={() => setOpen(false)}
      label="Payment cancelled"
      panelClassName="max-w-sm rounded-3xl bg-white p-6 text-center shadow-xl"
    >
      <XCircle size={44} className="mx-auto text-amber-500" />
      <p className="mt-3 text-sm font-semibold text-gray-800">Payment cancelled</p>
      <p className="mt-1 text-xs text-gray-500">
        No charge was made. You can try again whenever you&apos;re ready.
      </p>
      <button
        type="button"
        onClick={() => setOpen(false)}
        className="mt-5 w-full rounded-full bg-violet-50 px-4 py-2.5 text-sm font-bold text-brand-dark transition-colors hover:bg-violet-100"
      >
        Close
      </button>
    </Modal>
  );
}
