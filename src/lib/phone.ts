/**
 * Phone-number helpers shared by signup, login and account access.
 * Everything is stored and compared in E.164 (e.g. +919876543210).
 */
export const PHONE_E164 = /^\+[1-9]\d{6,14}$/;

/** Cleans a typed phone number into E.164, or returns null if it cannot be one. */
export function normalizePhone(input: string): string | null {
  const cleaned = input.trim().replace(/[\s\-().]/g, "");
  if (!cleaned) return null;

  if (cleaned.startsWith("+")) {
    return PHONE_E164.test(cleaned) ? cleaned : null;
  }
  if (cleaned.startsWith("00")) {
    const withPlus = `+${cleaned.slice(2)}`;
    return PHONE_E164.test(withPlus) ? withPlus : null;
  }
  if (!/^\d+$/.test(cleaned)) return null;

  // Bare Indian mobile numbers: 9876543210, 09876543210, 919876543210.
  if (cleaned.length === 10 && /^[6-9]/.test(cleaned)) return `+91${cleaned}`;
  if (cleaned.length === 11 && /^0[6-9]/.test(cleaned)) return `+91${cleaned.slice(1)}`;
  if (cleaned.length === 12 && /^91[6-9]/.test(cleaned)) return `+${cleaned}`;

  return null;
}

/** True when a login identifier is meant to be a phone number rather than an email. */
export function looksLikePhone(identifier: string): boolean {
  const value = identifier.trim();
  if (!value || value.includes("@")) return false;
  if (!/^[+\d][\d\s\-().]*$/.test(value)) return false;
  return value.replace(/\D/g, "").length >= 7;
}

/** Fast2SMS can only text Indian numbers. */
export function isIndianPhone(phone: string): boolean {
  return phone.startsWith("+91");
}

/** OTP purpose for the phone check at sign-up (sent by phone-otp/send, required by signup). */
export const SIGNUP_PHONE_OTP_PURPOSE = "signup-phone";
