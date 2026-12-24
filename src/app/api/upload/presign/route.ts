import { NextRequest, NextResponse } from "next/server";
import {
  ALLOWED_UPLOAD_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  UPLOAD_FOLDERS,
  type UploadFolder,
  buildS3Key,
  createPresignedUploadUrl,
} from "@/lib/s3";
import { resolveUploadOwnerId } from "@/lib/uploadOwnerResolver";
import { requireVerifiedCognitoAuth } from "@/lib/verifiedCognitoAuth";
import { BLOG_IMAGE_MIME_TYPES } from "@/features/blog/utils/blogImages";

const FOLDER_VALUES = Object.values(UPLOAD_FOLDERS);

function isUploadFolder(value: unknown): value is UploadFolder {
  return typeof value === "string" && (FOLDER_VALUES as string[]).includes(value);
}

/**
 * Issues a short-lived presigned S3 PUT URL.
 *
 * Login is checked first, before the request body is read, so a logged-out
 * caller always gets 401 and learns nothing about the upload rules.
 *
 * Supported folders:
 *
 * teacher-documents / course-media
 *   → Requires Cognito auth. Teacher is identified from
 *     auth.payload.sub - the browser's teacherId is not trusted
 *     (see the security fix note in 07-LESSONS-LEARNED.md).
 *
 * blog-images
 *   → Teacher-only (blog editor); PNG/JPEG only. Shown publicly through
 *     /api/blog-images/..., the bucket itself stays private.
 *
 * child-photos
 *   → Uses the parent's idToken cookie.
 *
 * See lib/uploadOwnerResolver.ts for the actual owner-lookup logic.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await requireVerifiedCognitoAuth(req);
    if ("error" in auth) {
      return auth.error;
    }

    const body = await req.json().catch(() => null);
    const { folder, fileName, contentType, size } = body ?? {};

    if (!isUploadFolder(folder)) {
      return NextResponse.json({ error: "Invalid or missing folder" }, { status: 400 });
    }

    if (!fileName || typeof fileName !== "string") {
      return NextResponse.json({ error: "fileName is required" }, { status: 400 });
    }

    if (!contentType || !ALLOWED_UPLOAD_MIME_TYPES.includes(contentType)) {
      return NextResponse.json(
        {
          error:
            "Unsupported file type. Allowed types are images, PDF, video, Word/Excel/PowerPoint, plain text, zip and audio files.",
        },
        { status: 400 },
      );
    }

    if (typeof size !== "number" || !Number.isInteger(size) || size <= 0) {
      return NextResponse.json({ error: "File size is required." }, { status: 400 });
    }

    const maxBytes = MAX_UPLOAD_BYTES[folder];
    if (size > maxBytes) {
      return NextResponse.json(
        { error: `File is too large. The maximum for this upload is ${Math.round(maxBytes / (1024 * 1024))} MB.` },
        { status: 413 },
      );
    }

    // Blog images are shown publicly, so they are limited to plain images.
    if (
      folder === UPLOAD_FOLDERS.BLOG_IMAGES &&
      !(BLOG_IMAGE_MIME_TYPES as readonly string[]).includes(contentType)
    ) {
      return NextResponse.json(
        { error: "Blog images must be PNG or JPEG." },
        { status: 400 },
      );
    }

    const owner = await resolveUploadOwnerId(folder, auth.payload);
    if ("error" in owner) {
      return owner.error;
    }

    const key = buildS3Key(folder, owner.ownerId, fileName);
    const uploadUrl = await createPresignedUploadUrl(key, contentType, size);

    return NextResponse.json({ uploadUrl, key });
  } catch (error) {
    console.error("Presign upload error:", error);
    return NextResponse.json({ error: "Failed to create upload URL" }, { status: 500 });
  }
}
