import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { randomUUID } from "crypto";

/**
 * Dedicated S3 client, using its own IAM user's credentials
 * (AWS_S3_ACCESS_KEY_ID / AWS_S3_SECRET_ACCESS_KEY) rather than the
 * shared default AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY, which
 * cognitoAdmin.ts relies on. Keeping these separate means the S3
 * upload IAM user only ever needs S3 permissions, and Cognito
 * keeps using its own separate identity.
 */
export const s3Client = new S3Client({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_S3_ACCESS_KEY_ID as string,
    secretAccessKey: process.env.AWS_S3_SECRET_ACCESS_KEY as string,
  },
});

export const S3_BUCKET = process.env.AWS_S3_BUCKET_NAME as string;

/**
 * The only folders the presign endpoint is allowed to issue
 * upload URLs for. Keeping this as an explicit allow-list stops
 * callers from writing to arbitrary paths in the bucket.
 */
export const UPLOAD_FOLDERS = {
  TEACHER_DOCUMENTS: "teacher-documents",
  CHILD_PHOTOS: "child-photos",
  COURSE_MEDIA: "course-media",
  HOMEWORK: "homework",
  RESOURCES: "resources",
  BLOG_IMAGES: "blog-images",
  COMMUNITY_FILES: "community-files",
} as const;

export type UploadFolder =
  (typeof UPLOAD_FOLDERS)[keyof typeof UPLOAD_FOLDERS];

export const ALLOWED_UPLOAD_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  // Small WebP thumbnails: the browser shrinks course images and photos
  // before upload (src/lib/shrinkImage.ts).
  "image/webp",
  "application/pdf",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  // Added for homework attachments/submissions (worksheets, typed
  // answers) — every other allowed type above was already image/
  // video/PDF only, none of which fit a plain-text or Word homework
  // file.
  "text/plain",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  // Added for the Resource Library (Sep 24, 2026) — a Teacher can
  // share "anything" with a Student, so the allow-list grows to
  // cover the other common study-material formats beyond
  // worksheets/PDFs: slides, spreadsheets, zipped bundles, audio.
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.ms-excel",
  "application/zip",
  "audio/mpeg",
  "audio/mp4",
  // Community (Dec 2026): Admin shares ebooks.
  "application/epub+zip",
] as const;

const MB = 1024 * 1024;

/**
 * Largest file (bytes) the presign endpoint will sign for each folder.
 * S3 itself refuses a PUT whose size differs from the signed size, so a
 * browser cannot upload more than this even if it ignores the check.
 */
export const MAX_UPLOAD_BYTES: Record<UploadFolder, number> = {
  "child-photos": 5 * MB,
  "blog-images": 5 * MB,
  homework: 25 * MB,
  "teacher-documents": 100 * MB,
  "course-media": 100 * MB,
  resources: 100 * MB,
  "community-files": 100 * MB,
};

/**
 * Builds a namespaced, unguessable object key. We never trust the
 * client-supplied file name for the key itself (only for the
 * extension), which avoids path traversal / overwrite issues.
 */
export function buildS3Key(folder: UploadFolder, ownerId: string, originalFileName: string) {
  const extMatch = originalFileName.match(/\.[a-zA-Z0-9]+$/);
  const ext = extMatch ? extMatch[0].toLowerCase() : "";
  return `${folder}/${ownerId}/${randomUUID()}${ext}`;
}

/**
 * Returns a short-lived URL the browser can PUT the file bytes to
 * directly. This keeps large files (up to 50MB) off the Next.js
 * server entirely, avoiding request body size limits on the
 * hosting platform.
 */
export async function createPresignedUploadUrl(
  key: string,
  contentType: string,
  contentLength: number,
  expiresInSeconds = 300
) {
  // ContentLength is part of the signature: S3 answers 403 if the bytes
  // sent are not exactly this many, so the size cap cannot be bypassed.
  const command = new PutObjectCommand({
    Bucket: S3_BUCKET,
    Key: key,
    ContentType: contentType,
    ContentLength: contentLength,
  });

  return getSignedUrl(s3Client, command, {
    expiresIn: expiresInSeconds,
    signableHeaders: new Set(["content-length"]),
  });
}

/**
 * The bucket should stay fully private (no public read). Anything
 * that needs to display or download an uploaded file - the admin
 * review screen for teacher documents, or a parent viewing their
 * child's photo - should call this to get a short-lived GET URL
 * rather than relying on a public bucket URL.
 */
export async function createPresignedDownloadUrl(
  key: string,
  expiresInSeconds = 900
) {
  const command = new GetObjectCommand({
    Bucket: S3_BUCKET,
    Key: key,
  });

  return getSignedUrl(s3Client, command, { expiresIn: expiresInSeconds });
}

/**
 * How long one "stable" link stays byte-for-byte identical, and how long it
 * stays valid. See createStableDownloadUrl().
 */
const STABLE_URL_WINDOW_SECONDS = 3 * 24 * 60 * 60;
// SigV4 presigned URLs cannot live longer than 7 days.
const STABLE_URL_EXPIRES_SECONDS = 7 * 24 * 60 * 60;

/**
 * GET link for media shown in lists and cards (course thumbnails / intro
 * videos, teacher and student photos).
 *
 * A normal presigned URL contains the signing time, so every API call
 * returns a different URL and the browser re-downloads the same image each
 * time. Here the signing time is rounded down to a 3-day window, so every
 * call inside that window returns exactly the same URL; the browser then
 * caches the file. The URL is still valid for at least 4 days after any call.
 *
 * The cache header is baked into the link (response-cache-control). It is
 * safe to cache for days because object keys are unique (UUID) and a
 * replaced image gets a new key, and so a new link.
 *
 * Needs the explicit IAM user credentials used above (role credentials
 * expire sooner than 7 days). Use `private: true` for anything that is not
 * public (children's photos) so shared caches never keep it.
 */
export async function createStableDownloadUrl(
  key: string,
  options: { private?: boolean } = {},
) {
  const windowMs = STABLE_URL_WINDOW_SECONDS * 1000;
  const signingDate = new Date(Math.floor(Date.now() / windowMs) * windowMs);

  const command = new GetObjectCommand({
    Bucket: S3_BUCKET,
    Key: key,
    ResponseCacheControl: `${options.private ? "private" : "public"}, max-age=${STABLE_URL_WINDOW_SECONDS}, immutable`,
  });

  return getSignedUrl(s3Client, command, {
    expiresIn: STABLE_URL_EXPIRES_SECONDS,
    signingDate,
  });
}

/**
 * Removes one object. Callers treat this as best-effort cleanup after the
 * database row is gone (a failure leaves an orphaned object, never a
 * dangling reference).
 */
export async function deleteS3Object(key: string) {
  await s3Client.send(new DeleteObjectCommand({ Bucket: S3_BUCKET, Key: key }));
}

/**
 * Short-lived GET link that makes the browser open the file in a tab
 * (`download = false`) or save it (`download = true`), under its original
 * name. Used for files that are gated behind a membership check: the caller
 * checks access first, then redirects to this link straight away.
 */
export async function createPresignedFileLink(
  key: string,
  options: { fileName: string; contentType: string; download: boolean },
  expiresInSeconds = 120,
) {
  const asciiName = options.fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const disposition = `${options.download ? "attachment" : "inline"}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(options.fileName)}`;

  const command = new GetObjectCommand({
    Bucket: S3_BUCKET,
    Key: key,
    ResponseContentDisposition: disposition,
    ResponseContentType: options.contentType,
  });

  return getSignedUrl(s3Client, command, { expiresIn: expiresInSeconds });
}
