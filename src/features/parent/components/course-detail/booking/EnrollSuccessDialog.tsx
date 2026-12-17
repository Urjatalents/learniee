"use client";

import { CheckCircle2, MessageCircle } from "lucide-react";
import { useRouter } from "next/navigation";

import { Modal } from "@/components/ui/modal";

import type { useEnrollment } from "./useEnrollment";

interface Props {
  enroll: ReturnType<typeof useEnrollment>;
  /** Group class: the confirmation is about a seat, and points to the Group classes page. */
  isGroup: boolean;
}

const GROUP_PATH = "/parent/group-classes";

/**
 * "Payment successful" confirmation. It lives in the booking panel (not in the
 * pay button) because the panel swaps the pay form for an "already enrolled"
 * card the moment the enrollment exists, which used to unmount the popup after
 * a fraction of a second. Here it stays until the parent picks a button; a
 * click outside it or Escape does not dismiss it.
 */
export default function EnrollSuccessDialog({ enroll, isGroup }: Props) {
  const router = useRouter();
  const { enrollSuccess, clearEnrollSuccess, enrollChatRoomId } = enroll;

  if (!enrollSuccess) return null;

  const goTo = (path: string) => {
    clearEnrollSuccess();
    router.push(path);
  };

  return (
    <Modal
      onClose={() => {}}
      label={isGroup ? "Group seat confirmation" : "Payment confirmation"}
      panelClassName="max-w-sm rounded-3xl bg-white p-6 text-center shadow-xl"
    >
      <CheckCircle2 size={44} className="mx-auto text-emerald-500" />
      {isGroup && <p className="mt-3 font-heading text-base font-bold text-gray-800">You&apos;re in the group!</p>}
      <p className={`${isGroup ? "mt-1.5" : "mt-3"} text-sm font-semibold text-gray-800`}>{enrollSuccess}</p>
      {isGroup && (
        <p className="mt-2 text-xs text-gray-500">
          You can follow the approval, class timings and group chat from Group classes.
        </p>
      )}

      <div className="mt-5 flex flex-col gap-2">
        {isGroup && (
          <button
            type="button"
            onClick={() => goTo(GROUP_PATH)}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-brand-dark px-4 py-2.5 text-sm font-bold text-white transition-colors"
          >
            Go to group classes
          </button>
        )}
        {enrollChatRoomId && (
          <button
            type="button"
            onClick={() => goTo(`/parent/chat/${enrollChatRoomId}`)}
            className={
              isGroup
                ? "flex w-full items-center justify-center gap-2 rounded-full bg-violet-50 px-4 py-2.5 text-sm font-bold text-brand-dark transition-colors hover:bg-violet-100"
                : "flex w-full items-center justify-center gap-2 rounded-full bg-brand-dark px-4 py-2.5 text-sm font-bold text-white transition-colors"
            }
          >
            <MessageCircle size={14} />
            {isGroup ? "Open group chat" : "Chat"}
          </button>
        )}
        <button
          type="button"
          onClick={clearEnrollSuccess}
          className="w-full rounded-full bg-violet-50 px-4 py-2.5 text-sm font-bold text-brand-dark transition-colors hover:bg-violet-100"
        >
          Close
        </button>
      </div>
    </Modal>
  );
}
