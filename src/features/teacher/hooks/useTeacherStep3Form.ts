"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { validateFile } from "@/features/shared/utils/validateFile";
import { uploadTeacherFile } from "@/features/teacher/utils/uploadTeacherFile";
import {
  DOCUMENT_SLOTS,
  MAX_ADDITIONAL_DEGREES,
  STEP3_ACCEPTED_TYPES,
  STEP3_MAX_FILE_SIZE_MB,
  type DocumentKey,
} from "@/features/teacher/types/step3";
import {
  PAN_FORMAT_MESSAGE,
  PAN_PATTERN,
  normalizePan,
} from "@/features/teacher/utils/pan";

export interface DegreeRow {
  id: string;
  name: string;
  file: File | null;
  nameError: string;
  fileError: string;
}

function checkFile(file: File | null) {
  return validateFile(file, {
    allowedTypes: STEP3_ACCEPTED_TYPES,
    allowedTypesLabel: "PNG, JPG, or PDF files",
    maxSizeBytes: STEP3_MAX_FILE_SIZE_MB * 1024 * 1024,
    maxSizeLabel: `${STEP3_MAX_FILE_SIZE_MB}MB`,
  });
}

const emptyFiles: Record<DocumentKey, File | null> = {
  dobProof: null,
  addressProof: null,
  qualificationProof: null,
  panProof: null,
};

export function useTeacherStep3Form() {
  const router = useRouter();

  const [teacherId, setTeacherId] = useState<string | null>(null);
  const [panCardNumber, setPanValue] = useState("");
  const [panError, setPanError] = useState("");
  const [highestQualification, setQualificationValue] = useState("");
  const [qualificationError, setQualificationError] = useState("");
  const [degrees, setDegrees] = useState<DegreeRow[]>([]);
  const [files, setFiles] = useState<Record<DocumentKey, File | null>>(emptyFiles);
  const [fileErrors, setFileErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  useEffect(() => {
    const id = localStorage.getItem("teacherId");

    if (!id) {
      router.push("/teacher/onboarding/step1");
      return;
    }

    setTeacherId(id);
  }, [router]);

  function handleFileSelect(slotKey: DocumentKey, file: File | null) {
    const error = checkFile(file);

    setFileErrors((prev) => ({ ...prev, [slotKey]: error }));
    setFiles((prev) => ({ ...prev, [slotKey]: error ? null : file }));
  }

  function setPanCardNumber(value: string) {
    setPanValue(normalizePan(value));
    setPanError("");
  }

  /** Shows the format error once the teacher leaves the field. */
  function validatePan() {
    const valid = PAN_PATTERN.test(panCardNumber);
    setPanError(valid ? "" : PAN_FORMAT_MESSAGE);
    return valid;
  }

  function setHighestQualification(value: string) {
    setQualificationValue(value);
    setQualificationError("");
  }

  function addDegree() {
    setDegrees((prev) =>
      prev.length >= MAX_ADDITIONAL_DEGREES
        ? prev
        : [...prev, { id: crypto.randomUUID(), name: "", file: null, nameError: "", fileError: "" }],
    );
  }

  function removeDegree(id: string) {
    setDegrees((prev) => prev.filter((row) => row.id !== id));
  }

  function updateDegree(id: string, changes: Partial<DegreeRow>) {
    setDegrees((prev) => prev.map((row) => (row.id === id ? { ...row, ...changes } : row)));
  }

  function handleDegreeFile(id: string, file: File | null) {
    const error = checkFile(file);
    updateDegree(id, { file: error ? null : file, fileError: error });
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    if (!teacherId) {
      setSubmitError("Teacher ID is missing.");
      return;
    }

    setSubmitError("");

    // Every document, the qualification, the PAN and each added degree are required.
    const missing = DOCUMENT_SLOTS.filter(({ key }) => !files[key]);
    const qualificationMissing = !highestQualification.trim();
    const panValid = validatePan();
    const checkedDegrees = degrees.map((row) => ({
      ...row,
      nameError: row.name.trim() ? "" : "Degree name is required.",
      fileError: row.file ? "" : row.fileError || "Degree photo is required.",
    }));
    const degreesValid = checkedDegrees.every((row) => !row.nameError && !row.fileError);

    setDegrees(checkedDegrees);
    setQualificationError(qualificationMissing ? "Highest qualification is required." : "");

    if (missing.length > 0) {
      setFileErrors((prev) => {
        const next = { ...prev };
        for (const { key, label } of missing) {
          next[key] = `${label} is required.`;
        }
        return next;
      });
    }

    if (missing.length > 0 || qualificationMissing || !panValid || !degreesValid) {
      setSubmitError("Please complete the highlighted fields before submitting.");
      return;
    }

    setSubmitting(true);

    try {
      // 1. Upload every selected document to S3.
      const uploadEntries = await Promise.all(
        DOCUMENT_SLOTS.map(async ({ key }) => {
          const file = files[key];
          if (!file) return [key, undefined] as const;

          return [key, await uploadTeacherFile(file, teacherId)] as const;
        }),
      );

      const uploadedFiles = Object.fromEntries(uploadEntries) as Partial<
        Record<DocumentKey, Awaited<ReturnType<typeof uploadTeacherFile>>>
      >;

      const additionalDegrees = await Promise.all(
        degrees.map(async (row) => ({
          name: row.name.trim(),
          file: row.file ? await uploadTeacherFile(row.file, teacherId) : undefined,
        })),
      );

      // 2. Save PAN + document metadata, completing onboarding.
      const res = await fetch("/api/teacher/onboarding/step3", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          teacherId,
          panCardNumber,
          dobProof: uploadedFiles.dobProof,
          addressProof: uploadedFiles.addressProof,
          qualificationProof: uploadedFiles.qualificationProof,
          panProof: uploadedFiles.panProof,
          highestQualification: highestQualification.trim(),
          additionalDegrees,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Failed to save documents.");
      }

      localStorage.removeItem("teacherId");
      router.push("/teacher/pending-approval");
    } catch (error) {
      console.error("Step 3 submission error:", error);
      setSubmitError(
        error instanceof Error
          ? error.message
          : "Something went wrong. Please try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return {
    panCardNumber,
    setPanCardNumber,
    panError,
    validatePan,
    highestQualification,
    setHighestQualification,
    qualificationError,
    degrees,
    addDegree,
    removeDegree,
    updateDegree,
    handleDegreeFile,
    files,
    fileErrors,
    handleFileSelect,
    submitting,
    submitError,
    handleSubmit,
    goBack: () => router.back(),
  };
}
