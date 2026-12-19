"use client";

import { useEffect, useState } from "react";

/**
 * Generic multi-file upload field with local preview (image/PDF) and a
 * list of already-uploaded files. Originally duplicated near-verbatim
 * between CertificationUpload.tsx and AwardUpload.tsx (Teacher Step 2) —
 * consolidated here since the only real difference between them was the
 * label/id and copy text. Parameterize instead of copy-pasting for any
 * future upload field of this shape.
 */

export interface UploadedFileMeta {
  id: string;
  originalFileName: string;
  mimeType: string;
  fileSize: number;
}

interface PreviewFile {
  file: File;
  url: string;
}

export const DEFAULT_ALLOWED_TYPES = [
  "image/png",
  "image/jpeg",
  "application/pdf",
];

export const DEFAULT_MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50MB

export interface MultiFileUploadFieldProps {
  /** Used for the <input id> / <label htmlFor> pair — must be unique on the page. */
  id: string;
  /** Field label shown above the upload box. */
  label: string;
  /** Copy inside the dashed upload box, e.g. "Click to upload certifications". */
  uploadHint?: string;
  /** Small helper line under the label, e.g. what kind of documents to upload. */
  helperText?: string;
  files: File[];
  existingFiles: UploadedFileMeta[];
  onChange: (files: File[]) => void;
  error?: string;
  allowedTypes?: string[];
  maxFileSizeBytes?: number;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fileKindLabel(mimeType: string): string {
  if (mimeType === "application/pdf") return "PDF";
  if (mimeType === "image/png") return "PNG";
  if (mimeType === "image/jpeg") return "JPG";
  return "File";
}

export default function MultiFileUploadField({
  id,
  label,
  uploadHint,
  helperText,
  files,
  existingFiles,
  onChange,
  error,
  allowedTypes = DEFAULT_ALLOWED_TYPES,
  maxFileSizeBytes = DEFAULT_MAX_FILE_SIZE_BYTES,
}: MultiFileUploadFieldProps) {
  const [previews, setPreviews] = useState<PreviewFile[]>([]);

  // Create browser preview URLs whenever selected files change; clean up on change/unmount.
  useEffect(() => {
    const previewFiles = files.map((file) => ({
      file,
      url: URL.createObjectURL(file),
    }));

    setPreviews(previewFiles);

    return () => {
      previewFiles.forEach((preview) => URL.revokeObjectURL(preview.url));
    };
  }, [files]);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const selectedFiles = Array.from(e.target.files ?? []);

    const validFiles = selectedFiles.filter((file) => {
      const validType = allowedTypes.includes(file.type);
      const validSize = file.size <= maxFileSizeBytes;
      return validType && validSize;
    });

    onChange([...files, ...validFiles]);

    // Allows selecting the same file again.
    e.target.value = "";
  }

  function removeFile(index: number) {
    onChange(files.filter((_, fileIndex) => fileIndex !== index));
  }

  const maxSizeLabel = `${Math.round(maxFileSizeBytes / (1024 * 1024))}MB`;

  return (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1.5">
        {label}
      </label>
      {helperText && (
        <p className="text-xs text-gray-500 -mt-1 mb-2">{helperText}</p>
      )}

      {/* Upload box */}
      <label
        htmlFor={id}
        className="border-2 border-dashed border-gray-200 rounded-xl p-5 text-sm text-gray-500 bg-white cursor-pointer block hover:bg-violet-50/50 hover:border-violet-200 transition-colors"
      >
        <input
          id={id}
          type="file"
          multiple
          accept={allowedTypes.join(",")}
          className="hidden"
          onChange={handleFileChange}
        />

        <p className="text-center">
          {uploadHint ?? `Click to upload ${label.toLowerCase()}`}
        </p>

        <p className="text-xs text-center mt-2">
          PDF, PNG, JPG | Max {maxSizeLabel} per file
        </p>
      </label>

      {/* Newly selected files — not uploaded until the form is submitted */}
      {previews.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold text-gray-600 mb-2">
            Ready to upload ({previews.length})
          </p>

          <ul className="space-y-2">
            {previews.map(({ file, url }, index) => (
              <li
                key={`${file.name}-${index}`}
                className="flex items-center gap-3 border rounded-lg p-2.5 bg-white"
              >
                {file.type.startsWith("image/") ? (
                  <img loading="lazy" decoding="async"
                    src={url}
                    alt=""
                    className="size-12 rounded-md border object-cover bg-gray-50 shrink-0"
                  />
                ) : (
                  <div className="size-12 rounded-md border bg-violet-50 text-violet-600 text-xs font-semibold flex items-center justify-center shrink-0">
                    {fileKindLabel(file.type)}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-gray-800 truncate">
                    {file.name}
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {fileKindLabel(file.type)} · {formatFileSize(file.size)}
                  </p>
                </div>

                <a
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-violet-600 hover:text-violet-800 shrink-0"
                >
                  View
                </a>

                <button
                  type="button"
                  onClick={() => removeFile(index)}
                  className="text-xs text-red-600 hover:text-red-800 shrink-0"
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Already-uploaded files */}
      {existingFiles.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-semibold text-gray-600 mb-2">
            Already uploaded ({existingFiles.length})
          </p>

          <ul className="space-y-2">
            {existingFiles.map((file) => (
              <li
                key={file.id}
                className="flex items-center gap-3 border border-green-200 rounded-lg p-2.5 bg-green-50"
              >
                <div className="size-12 rounded-md border border-green-200 bg-white text-green-700 text-xs font-semibold flex items-center justify-center shrink-0">
                  {fileKindLabel(file.mimeType)}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-green-800 truncate">
                    {file.originalFileName}
                  </p>
                  <p className="text-xs text-green-700 mt-0.5">
                    {fileKindLabel(file.mimeType)} · {formatFileSize(file.fileSize)}
                  </p>
                </div>

                <span className="text-xs font-medium text-green-700 shrink-0">
                  ✓ Uploaded
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
    </div>
  );
}
