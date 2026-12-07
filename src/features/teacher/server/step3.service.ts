import { prisma } from "@/lib/prisma";
import {
  upsertSingleTeacherFile,
  type TeacherFileInput,
} from "@/features/teacher/server/teacherFile.service";

export interface Step3Input {
  teacherId: string;
  panCardNumber?: string;
  dobProof?: TeacherFileInput;
  addressProof?: TeacherFileInput;
  qualificationProof?: TeacherFileInput;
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
    label: "Highest Degree / Qualification Certificate",
  },
] as const;

/**
 * All three proof documents are mandatory: each must either be in this
 * request or already saved from an earlier submission.
 */
async function assertRequiredDocuments(input: Step3Input) {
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

/**
 * Saves the PAN number, marks onboarding complete, and saves any of
 * the three Step 3 documents that were uploaded.
 */
export async function saveStep3FormData(input: Step3Input) {
  await assertRequiredDocuments(input);

  const updatedTeacher = await prisma.teacher.update({
    where: { id: input.teacherId },
    data: {
      panCardNumber: input.panCardNumber?.trim() || null,
      currentStep: 3,
      onboardingStatus: "COMPLETED",
    },
  });

  if (input.dobProof) {
    await upsertSingleTeacherFile(
      input.teacherId,
      "DOB_PROOF",
      input.dobProof,
    );
  }

  if (input.addressProof) {
    await upsertSingleTeacherFile(
      input.teacherId,
      "ADDRESS_PROOF",
      input.addressProof,
    );
  }

  if (input.qualificationProof) {
    await upsertSingleTeacherFile(
      input.teacherId,
      "QUALIFICATION_PROOF",
      input.qualificationProof,
    );
  }

  return updatedTeacher;
}
