/** Indian PAN: 5 letters, 4 digits, 1 letter. Shared by the Step 3 form and API. */
export const PAN_PATTERN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

export const PAN_LENGTH = 10;

export const PAN_FORMAT_MESSAGE = "Enter a valid PAN in the format AAAAA9999A.";

export function normalizePan(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}
