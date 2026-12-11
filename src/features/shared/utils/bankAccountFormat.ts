/**
 * Format rules for a teacher's payout bank details. Pure (no server imports),
 * so the Bank account form and the API apply exactly the same checks.
 */

/** 4 letters (bank), "0", 6 letters/digits (branch), e.g. HDFC0001234. */
export const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;
/** Indian bank account numbers are 9–18 digits. */
export const ACCOUNT_NUMBER_PATTERN = /^\d{9,18}$/;
/** Letters, spaces and . ' - only, as printed on the passbook / cheque. */
export const HOLDER_NAME_PATTERN = /^[A-Za-z][A-Za-z .'-]*$/;
/** Bank / branch names: letters, digits, spaces and common punctuation. */
export const BANK_TEXT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 .,'&()\/-]*$/;

export const HOLDER_NAME_MAX = 100;
export const BANK_TEXT_MAX = 100;

export interface BankAccountFields {
  accountHolderName: string;
  accountNumber: string;
  confirmAccountNumber?: string;
  ifscCode: string;
  bankName?: string;
  branchName?: string;
}

export type BankAccountErrors = Partial<
  Record<"accountHolderName" | "accountNumber" | "confirmAccountNumber" | "ifscCode" | "bankName" | "branchName", string>
>;

/** Trims, collapses spaces and upper-cases the IFSC — the stored form. */
export function normalizeBankAccount(input: BankAccountFields) {
  const clean = (v: string | undefined) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ") : "");
  return {
    accountHolderName: clean(input.accountHolderName),
    accountNumber: typeof input.accountNumber === "string" ? input.accountNumber.replace(/\s+/g, "") : "",
    confirmAccountNumber:
      typeof input.confirmAccountNumber === "string" ? input.confirmAccountNumber.replace(/\s+/g, "") : undefined,
    ifscCode: clean(input.ifscCode).replace(/\s+/g, "").toUpperCase(),
    bankName: clean(input.bankName),
    branchName: clean(input.branchName),
  };
}

/** Returns one message per invalid field; an empty object means valid. */
export function validateBankAccount(input: BankAccountFields): BankAccountErrors {
  const v = normalizeBankAccount(input);
  const errors: BankAccountErrors = {};

  if (v.accountHolderName.length < 2) {
    errors.accountHolderName = "Enter the name on the account.";
  } else if (v.accountHolderName.length > HOLDER_NAME_MAX) {
    errors.accountHolderName = `Name must be at most ${HOLDER_NAME_MAX} characters.`;
  } else if (!HOLDER_NAME_PATTERN.test(v.accountHolderName)) {
    errors.accountHolderName = "Use letters only (spaces, . ' - allowed).";
  }

  if (!ACCOUNT_NUMBER_PATTERN.test(v.accountNumber)) {
    errors.accountNumber = "Enter a valid account number (9–18 digits).";
  } else if (/^0+$/.test(v.accountNumber)) {
    errors.accountNumber = "Account number can’t be all zeros.";
  }

  if (v.confirmAccountNumber !== undefined && v.confirmAccountNumber !== v.accountNumber) {
    errors.confirmAccountNumber = "Account numbers don’t match.";
  }

  if (!IFSC_PATTERN.test(v.ifscCode)) {
    errors.ifscCode = "Enter a valid 11-character IFSC, e.g. HDFC0001234.";
  }

  for (const field of ["bankName", "branchName"] as const) {
    const value = v[field];
    if (!value) continue;
    if (value.length > BANK_TEXT_MAX) {
      errors[field] = `Must be at most ${BANK_TEXT_MAX} characters.`;
    } else if (!BANK_TEXT_PATTERN.test(value)) {
      errors[field] = "Use letters, numbers and basic punctuation only.";
    }
  }

  return errors;
}
