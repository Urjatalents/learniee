import "server-only";

import { prisma } from "@/lib/prisma";
import { createPresignedDownloadUrl } from "@/lib/s3";

const PHOTO_URL_SECONDS = 60 * 60;

/**
 * Presigned photo URL for each student id (null = no photo / signing failed).
 * `Student.photoUrl` holds the S3 *key*; the key itself is never returned.
 * Callers must only pass ids the requester is already allowed to see (e.g. a
 * teacher's own enrollments) — this helper does no access check.
 */
export async function getStudentPhotoUrls(
  studentIds: string[],
): Promise<Map<string, string | null>> {
  const ids = Array.from(new Set(studentIds));
  const result = new Map<string, string | null>(ids.map((id) => [id, null]));

  if (ids.length === 0) return result;

  try {
    const rows = await prisma.student.findMany({
      where: { id: { in: ids }, photoUrl: { not: null } },
      select: { id: true, photoUrl: true },
    });

    await Promise.all(
      rows.map(async (row) => {
        if (!row.photoUrl) return;

        try {
          result.set(row.id, await createPresignedDownloadUrl(row.photoUrl, PHOTO_URL_SECONDS));
        } catch (error) {
          console.error("Student photo signing failed:", error);
        }
      }),
    );
  } catch (error) {
    console.error("Student photo lookup failed:", error);
  }

  return result;
}
