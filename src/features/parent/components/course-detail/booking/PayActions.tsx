"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, MessageCircle } from "lucide-react";
import { useRouter } from "next/navigation";

import type { useEnrollment } from "./useEnrollment";

interface Props {
  enroll: ReturnType<typeof useEnrollment>;
  /** Price shown on the button (before GST). Null until a plan can be priced. */
  total: number | null;
  /** Button verb, e.g. "Enroll" or "Join group". */
  action: string;
  disabled: boolean;
}

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/**
 * The pay step: one button, plus a "use wallet" switch when there is a balance.
 * The switch decides between the card/UPI, part-wallet and wallet-only flows.
 */
export default function PayActions({ enroll, total, action, disabled }: Props) {
  const router = useRouter();
  const [useWallet, setUseWallet] = useState(false);
  const {
    enrolling,
    enrollError,
    enrollSuccess,
    enrollChatRoomId,
    handleEnroll,
    handleEnrollWithWallet,
    handleEnrollPartWallet,
    walletBalance,
  } = enroll;

  const canUseWallet = total !== null && walletBalance !== null && walletBalance >= 1;
  const walletOn = canUseWallet && useWallet;
  const walletCoversAll = walletOn && walletBalance >= total;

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
        <div className="mb-2">
          <div className="flex items-start gap-2 text-xs text-emerald-600 font-semibold">
            <CheckCircle2 size={14} className="flex-shrink-0 mt-0.5" />
            {enrollSuccess}
          </div>

          {enrollChatRoomId && (
            <button
              type="button"
              onClick={() => router.push(`/parent/chat/${enrollChatRoomId}`)}
              className="mt-2 w-full flex items-center justify-center gap-2 text-xs font-bold text-brand-dark bg-violet-50 hover:bg-violet-100 px-4 py-2 rounded-full transition-colors"
            >
              <MessageCircle size={14} />
              Chat with your teacher
            </button>
          )}
        </div>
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
