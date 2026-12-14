"use client";

/**
 * Shrinks a PNG/JPEG in the browser to a small WebP before it is uploaded to
 * S3 (uploads go straight from the browser to S3, so this is the place to do
 * it). Any problem (old browser, no WebP encoder, odd file, result not
 * smaller) quietly returns the original file, so an upload never fails
 * because of this step.
 */

export type ShrinkPreset = "thumbnail" | "avatar";

const PRESETS: Record<ShrinkPreset, { maxEdge: number; quality: number }> = {
  // Course card / course page image (shown 16:9, crisp on retina).
  thumbnail: { maxEdge: 1280, quality: 0.8 },
  // Profile / child photos (shown as small circles).
  avatar: { maxEdge: 512, quality: 0.82 },
};

const SHRINKABLE = ["image/png", "image/jpeg"];

async function decode(
  file: File,
): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
  }

  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => {} };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function shrinkImageToWebp(file: File, preset: ShrinkPreset): Promise<File> {
  if (typeof document === "undefined" || !SHRINKABLE.includes(file.type)) return file;

  const { maxEdge, quality } = PRESETS[preset];

  try {
    const decoded = await decode(file);

    try {
      if (!decoded.width || !decoded.height) return file;

      const scale = Math.min(1, maxEdge / Math.max(decoded.width, decoded.height));
      const width = Math.max(1, Math.round(decoded.width * scale));
      const height = Math.max(1, Math.round(decoded.height * scale));

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      if (!ctx) return file;

      ctx.drawImage(decoded.source, 0, 0, width, height);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/webp", quality),
      );

      // Browsers that cannot encode WebP hand back a PNG; keep the original then.
      if (!blob || blob.type !== "image/webp" || blob.size >= file.size) return file;

      const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
      return new File([blob], `${baseName}.webp`, { type: "image/webp", lastModified: Date.now() });
    } finally {
      decoded.close();
    }
  } catch {
    return file;
  }
}
