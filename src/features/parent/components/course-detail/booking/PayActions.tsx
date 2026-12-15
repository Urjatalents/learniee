"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, MessageCircle } from "lucide-react";
import { useRouter } from "next/navigation";

import { Modal } from "@/components/ui/modal";

import type { useEnrollment } from "./useEnrollment";

interface Props {
  enroll: ReturnType<typeof useEnrollment>;
  /** Price shown on the button (before GST). Null until a plan can be priced. */
  total: number | null;
  /** Button verb, e.g. "Enroll" or "Join group". */
  action: string;
  disabled: boolean;
  /** Where to go once the payment is confirmed (e.g. the group classes page). */
  successPath?: string;
}

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/**
 * The pay step: one button, plus a "use wallet" switch when there is a balance.
 * The switch decides between the card/UPI, part-wallet and wallet-only flows.
 */
export default function PayActions({ enroll, total, action, disabled, successPath }: Props) {
  const router = useRouter();
  const [useWallet, setUseWallet] = useState(false);
  const {
    enrolling,
    enrollError,
    enrollSuccess,
    clearEnrollSuccess,
    enrollChatRoomId,
    handleEnroll,
    handleEnrollWithWallet,
    handleEnrollPartWallet,
    walletBalance,
  } = enroll;

  const canUseWallet = total !== null && walletBalance !== null && walletBalance >= 1;
  const walletOn = canUseWallet && useWallet;
  const walletCoversAll = walletOn && walletBalance >= total;

  // Closing the confirmation (or its button) lands on the page the caller chose.
  const finish = () => {
    clearEnrollSuccess();

    if (successPath) router.push(successPath);
  };

  const pay = walletCoversAll
    ? handleEnrollWithWallet
    : walletOn
      ? handleEnrollPartWallet
      : handleEnroll;

  const label =
    total === null
      ? action
      : walletCoversAll
        ? `Pay ${inr(total)} from wallet`
        : walletOn
          ? `Pay remaining ${inr(Math.round((total - walletBalance) * 100) / 100)} & ${action}`
          : `Pay ${inr(total)} & ${action}`;

  return (
    <div>
      {canUseWallet && (
        <label className="mb-3 flex cursor-pointer items-center gap-2.5 rounded-xl border border-violet-100 px-3 py-2.5 text-xs font-semibold text-gray-700">
          <input
            type="checkbox"
            checked={useWallet}
            onChange={(e) => setUseWallet(e.target.checked)}
            className="size-4 accent-brand"
          />
          Use wallet balance ({inr(walletBalance)})
        </label>
      )}

      {enrollError && <p className="text-xs text-red-600 mb-2">{enrollError}</p>}

      {enrollSuccess && (
        <Modal
          onClose={finish}
          label="Payment confirmation"
          panelClassName="max-w-sm rounded-3xl bg-white p-6 text-center shadow-xl"
        >
          <CheckCircle2 size={44} className="mx-auto text-emerald-500" />
          <p className="mt-3 text-sm font-semibold text-gray-800">{enrollSuccess}</p>

          <div className="mt-5 flex flex-col gap-2">
            {successPath && (
              <button
                type="button"
                onClick={finish}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-brand-dark px-4 py-2.5 text-sm font-bold text-white transition-colors"
              >
                Go to group classes
              </button>
            )}
            {enrollChatRoomId && (
              <button
                type="button"
                onClick={() => {
                  clearEnrollSuccess();
                  router.push(`/parent/chat/${enrollChatRoomId}`);
                }}
                className={
                  successPath
                    ? "flex w-full items-center justify-center gap-2 rounded-full bg-violet-50 px-4 py-2.5 text-sm font-bold text-brand-dark transition-colors hover:bg-violet-100"
                    : "flex w-full items-center justify-center gap-2 rounded-full bg-brand-dark px-4 py-2.5 text-sm font-bold text-white transition-colors"
                }
              >
                <MessageCircle size={14} />
                Chat
              </button>
            )}
            <button
              type="button"
              onClick={finish}
              className="w-full rounded-full bg-violet-50 px-4 py-2.5 text-sm font-bold text-brand-dark transition-colors hover:bg-violet-100"
            >
              Close
            </button>
          </div>
        </Modal>
      )}

      <button
        type="button"
        onClick={pay}
        disabled={disabled || enrolling}
        className="w-full text-sm font-bold text-white bg-brand-dark px-4 py-2.5 rounded-full disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-colors"
      >
        {enrolling && <Loader2 size={14} className="animate-spin" />}
        {label}
      </button>

      <p className="mt-2 text-center text-[11px] text-gray-400">
        {walletCoversAll ? "" : "GST is added at payment. "}The teacher approves after you pay.
      </p>
    </div>
  );
}
