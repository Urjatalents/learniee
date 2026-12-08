export type DocumentKey =
  | "dobProof"
  | "addressProof"
  | "qualificationProof"
  | "panProof";

export interface DocumentSlot {
  key: DocumentKey;
  label: string;
}

export const DOCUMENT_SLOTS: DocumentSlot[] = [
  { key: "dobProof", label: "Date of Birth Proof" },
  { key: "addressProof", label: "Address Proof" },
  { key: "qualificationProof", label: "Highest qualification photo" },
  { key: "panProof", label: "PAN card photo" },
];

export const STEP3_ACCEPTED_TYPES = ["image/png", "image/jpeg", "application/pdf"];
export const STEP3_MAX_FILE_SIZE_MB = 50;

export const MAX_ADDITIONAL_DEGREES = 10;
export const MAX_DEGREE_NAME_LENGTH = 100;
