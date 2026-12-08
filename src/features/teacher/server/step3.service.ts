import { prisma } from "@/lib/prisma";
import {
  upsertSingleTeacherFile,
  type TeacherFileInput,
} from "@/features/teacher/server/teacherFile.service";
import {
  MAX_ADDITIONAL_DEGREES,
  MAX_DEGREE_NAME_LENGTH,
  STEP3_ACCEPTED_TYPES,
} from "@/features/teacher/types/step3";
import {
  PAN_FORMAT_MESSAGE,
  PAN_PATTERN,
  normalizePan,
} from "@/features/teacher/utils/pan";

export interface Step3Input {
  teacherId: string;
  highestQualification?: string;
  panCardNumber?: string;
  dobProof?: TeacherFileInput;
  addressProof?: TeacherFileInput;
  qualificationProof?: TeacherFileInput;
  panProof?: TeacherFileInput;
  additionalDegrees?: { name?: string; file?: TeacherFileInput }[];
}

export class Step3AuthorizationError extends Error {}
export class Step3NotFoundError extends Error {}
export class Step3ValidationError extends Error {}

/**
 * Finds the Teacher for the authenticated Cognito user and confirms
 * the teacherId the client sent actually belongs to them.
 */
export async function assertOwnsTeacher(cognitoSub: string, teacherId: string) {
  const teacher = await prisma.teacher.findUnique({
    where: { cognitoId: cognitoSub },
  });

  if (!teacher) {
    throw new Step3NotFoundError("Teacher not found.");
  }

  if (teacher.id !== teacherId) {
    throw new Step3AuthorizationError(
      "You are not authorized to update this teacher.",
    );
  }

  return teacher;
}

const REQUIRED_DOCUMENTS = [
  { field: "dobProof", type: "DOB_PROOF", label: "Date of Birth Proof" },
  { field: "addressProof", type: "ADDRESS_PROOF", label: "Address Proof" },
  {
    field: "qualificationProof",
    type: "QUALIFICATION_PROOF",
    label: "Highest qualification photo",
  },
  { field: "panProof", type: "PAN_PROOF", label: "PAN card photo" },
] as const;

/** True only for complete upload metadata of an accepted file type. */
function isUploadedFile(file: unknown): file is TeacherFileInput {
  if (!file || typeof file !== "object") return false;

  const f = file as Partial<TeacherFileInput>;

  return (
    typeof f.s3Key === "string" &&
    f.s3Key.length > 0 &&
    typeof f.originalFileName === "string" &&
    typeof f.mimeType === "string" &&
    STEP3_ACCEPTED_TYPES.includes(f.mimeType) &&
    typeof f.fileSize === "number"
  );
}

/**
 * All proof documents are mandatory: each must either be in this
 * request or already saved from an earlier submission.
 */
async function assertRequiredDocuments(input: Step3Input) {
  const invalid = REQUIRED_DOCUMENTS.filter(
    (doc) => input[doc.field] && !isUploadedFile(input[doc.field]),
  );

  if (invalid.length > 0) {
    throw new Step3ValidationError(
      `Invalid upload: ${invalid.map((doc) => doc.label).join(", ")}.`,
    );
  }

  const existing = await prisma.teacherFile.findMany({
    where: {
      teacherId: input.teacherId,
      type: { in: REQUIRED_DOCUMENTS.map((doc) => doc.type) },
    },
    select: { type: true },
  });
  const existingTypes = new Set(existing.map((file) => file.type));

  const missing = REQUIRED_DOCUMENTS.filter(
    (doc) => !input[doc.field] && !existingTypes.has(doc.type),
  );

  if (missing.length > 0) {
    throw new Step3ValidationError(
      `Missing required documents: ${missing.map((doc) => doc.label).join(", ")}.`,
    );
  }
}

/** Every extra degree needs both a name and a photo. */
function parseAdditionalDegrees(raw: Step3Input["additionalDegrees"]) {
  if (raw == null) return [];

  if (!Array.isArray(raw) || raw.length > MAX_ADDITIONAL_DEGREES) {
    throw new Step3ValidationError(
      `You can add up to ${MAX_ADDITIONAL_DEGREES} additional degrees.`,
    );
  }

  return raw.map((degree) => {
    const name = typeof degree?.name === "string" ? degree.name.trim() : "";

    if (!name || name.length > MAX_DEGREE_NAME_LENGTH) {
      throw new Step3ValidationError(
        `Each degree needs a name of up to ${MAX_DEGREE_NAME_LENGTH} characters.`,
      );
    }

    const file = degree.file;

    if (!isUploadedFile(file)) {
      throw new Step3ValidationError(`Upload a photo for the degree "${name}".`);
    }

    return { name, file };
  });
}

/**
 * Validates everything first, then saves the documents, the degrees and
 * the PAN, and finally marks onboarding complete.
 */
export async function saveStep3FormData(input: Step3Input) {
  const highestQualification = String(input.highestQualification ?? "").trim();

  if (!highestQualification || highestQualification.length > MAX_DEGREE_NAME_LENGTH) {
    throw new Step3ValidationError(
      `Enter your highest qualification (up to ${MAX_DEGREE_NAME_LENGTH} characters).`,
    );
  }

  const panCardNumber = normalizePan(String(input.panCardNumber ?? ""));

  if (!PAN_PATTERN.test(panCardNumber)) {
    throw new Step3ValidationError(PAN_FORMAT_MESSAGE);
  }

  const degrees = parseAdditionalDegrees(input.additionalDegrees);

  await assertRequiredDocuments(input);

  for (const doc of REQUIRED_DOCUMENTS) {
    const file = input[doc.field];

    if (file) {
      await upsertSingleTeacherFile(input.teacherId, doc.type, file);
    }
  }

  // A submitted list replaces the earlier one, so re-submitting never duplicates.
  if (degrees.length > 0) {
    await prisma.$transaction([
      prisma.teacherFile.deleteMany({
        where: { teacherId: input.teacherId, type: "DEGREE_PROOF" },
      }),
      prisma.teacherFile.createMany({
        data: degrees.map(({ name, file }) => ({
          teacherId: input.teacherId,
          type: "DEGREE_PROOF" as const,
          title: name,
          s3Key: file.s3Key,
          originalFileName: file.originalFileName,
          mimeType: file.mimeType,
          fileSize: file.fileSize,
        })),
      }),
    ]);
  }

  await prisma.teacherProfessional.upsert({
    where: { teacherId: input.teacherId },
    update: { qualifications: highestQualification },
    create: { teacherId: input.teacherId, qualifications: highestQualification },
  });

  return prisma.teacher.update({
    where: { id: input.teacherId },
    data: {
      panCardNumber,
      currentStep: 3,
      onboardingStatus: "COMPLETED",
    },
  });
}
