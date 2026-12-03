import "server-only";

import { TeacherFileType } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { createPresignedDownloadUrl } from "@/lib/s3";

/** Longer than the 15-minute default so a dashboard left open keeps its photos. */
const PHOTO_URL_SECONDS = 60 * 60;

/**
 * Presigned profile-photo URL for each teacher id (null = no photo / signing
 * failed). One query for all ids. A missing photo must never break a page.
 */
export async function getTeacherPhotoUrls(
  teacherIds: string[],
): Promise<Map<string, string | null>> {
  const ids = Array.from(new Set(teacherIds));
  const result = new Map<string, string | null>(ids.map((id) => [id, null]));

  if (ids.length === 0) return result;

  try {
    const files = await prisma.teacherFile.findMany({
      where: { teacherId: { in: ids }, type: TeacherFileType.PROFILE_PHOTO },
      orderBy: { createdAt: "desc" },
      select: { teacherId: true, s3Key: true },
    });

    const latest = new Map<string, string>();
    for (const file of files) {
      if (!latest.has(file.teacherId)) latest.set(file.teacherId, file.s3Key);
    }

    await Promise.all(
      Array.from(latest, async ([teacherId, key]) => {
        try {
          result.set(teacherId, await createPresignedDownloadUrl(key, PHOTO_URL_SECONDS));
        } catch (error) {
          console.error("Teacher photo signing failed:", error);
        }
      }),
    );
  } catch (error) {
    console.error("Teacher photo lookup failed:", error);
  }

  return result;
}
