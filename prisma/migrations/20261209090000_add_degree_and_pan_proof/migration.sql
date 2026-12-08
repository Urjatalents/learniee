-- Additive: extra degrees (named, with a file) and the PAN card photo.
ALTER TYPE "TeacherFileType" ADD VALUE 'DEGREE_PROOF';
ALTER TYPE "TeacherFileType" ADD VALUE 'PAN_PROOF';

ALTER TABLE "TeacherFile" ADD COLUMN "title" TEXT;

-- PAN lives only on "Teacher". Keep any value that exists only on the old duplicate column.
UPDATE "Teacher" AS t
SET "panCardNumber" = d."panCardNumber"
FROM "TeacherDocuments" AS d
WHERE d."teacherId" = t."id"
  AND COALESCE(TRIM(t."panCardNumber"), '') = ''
  AND COALESCE(TRIM(d."panCardNumber"), '') <> '';

ALTER TABLE "TeacherDocuments" DROP COLUMN "panCardNumber";
