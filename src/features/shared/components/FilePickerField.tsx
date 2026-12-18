"use client";

import { useId, useRef } from "react";
import { FileUp, X } from "lucide-react";

/**
 * A clearly visible "Choose file" control (the browser's own file input is
 * easy to miss). Shows the chosen file's name with a remove button.
 * Single file; the parent keeps the `File` in its own state.
 */
export default function FilePickerField({
  id: idProp,
  file,
  onChange,
  label = "Choose file",
  accept,
  disabled = false,
  tone = "violet",
}: {
  /** Pass the id a surrounding <label htmlFor> points to. */
  id?: string;
  file: File | null;
  onChange: (file: File | null) => void;
  label?: string;
  accept?: string;
  disabled?: boolean;
  tone?: "violet" | "purple";
}) {
  const generatedId = useId();
  const id = idProp ?? generatedId;
  const inputRef = useRef<HTMLInputElement>(null);

  const ring =
    tone === "purple"
      ? "border-purple-300 text-purple-700 hover:bg-purple-50"
      : "border-violet-300 text-violet-700 hover:bg-violet-50";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        id={id}
        ref={inputRef}
        type="file"
        accept={accept}
        disabled={disabled}
        className="sr-only"
        onChange={(e) => onChange(e.target.files?.[0] ?? null)}
      />

      <label
        htmlFor={id}
        className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border-2 border-dashed bg-white px-3.5 py-2 text-sm font-semibold transition-colors focus-within:ring-2 focus-within:ring-violet-400 ${ring} ${
          disabled ? "pointer-events-none opacity-50" : ""
        }`}
      >
        <FileUp size={16} />
        {file ? "Change file" : label}
      </label>

      {file ? (
        <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-green-50 border border-green-200 px-2.5 py-1.5 text-xs font-medium text-green-800">
          <span className="truncate max-w-[220px]">{file.name}</span>
          <button
            type="button"
            aria-label="Remove file"
            onClick={() => {
              onChange(null);
              if (inputRef.current) inputRef.current.value = "";
            }}
            className="text-green-700 hover:text-red-600"
          >
            <X size={14} />
          </button>
        </span>
      ) : (
        <span className="text-xs text-gray-400">No file chosen</span>
      )}
    </div>
  );
}
