"use client";

import { useState } from "react";
import { Camera, Loader2 } from "lucide-react";

import ChildAvatar from "@/features/parent/components/ChildAvatar";
import { MAX_FILE_SIZE_MB } from "@/features/parent/hooks/useStudentForm";
import { PD_ERR } from "@/features/parent/components/courses/pdUi";
import { uploadFileToS3 } from "@/lib/uploadFileToS3";

/** Tap the photo to replace it; it uploads and saves straight away. */
export default function PhotoEditor({
  src,
  name,
  onSave,
}: {
  src: string | null;
  name: string;
  onSave: (photoKey: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function handleFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = ""; // so picking the same file again still fires
    if (!file) return;

    if (!["image/png", "image/jpeg"].includes(file.type)) {
      setError("Choose a PNG or JPG image.");
      return;
    }

    if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
      setError(`Photo must be under ${MAX_FILE_SIZE_MB}MB.`);
      return;
    }

    try {
      setBusy(true);
      setError("");
      await onSave(await uploadFileToS3({ file, folder: "child-photos", shrink: "avatar" }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't upload the photo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex shrink-0 flex-col items-center gap-2">
      <label className="relative cursor-pointer rounded-full focus-within:ring-4 focus-within:ring-pd-b100">
        <ChildAvatar src={src} name={name} size="lg" />
        <span className="absolute bottom-0 right-0 grid size-8 place-items-center rounded-full bg-pd-brand text-white ring-2 ring-white">
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Camera size={15} />}
        </span>
        <input
          type="file"
          accept="image/png,image/jpeg"
          disabled={busy}
          aria-label="Change photo"
          className="sr-only"
          onChange={(e) => void handleFile(e.currentTarget)}
        />
      </label>
      {error && (
        <p role="alert" className={`${PD_ERR} max-w-[160px] text-center`}>
          {error}
        </p>
      )}
    </div>
  );
}
