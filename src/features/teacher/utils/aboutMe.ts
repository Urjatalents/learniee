/** Shortest "About me" a teacher can save — enough for parents to learn something real. */
export const ABOUT_ME_MIN_CHARS = 100;

/** Error text for a too-short bio, or null when it is fine. Shared by the form and the server. */
export function aboutMeProblem(value: unknown): string | null {
  const length = typeof value === "string" ? value.trim().length : 0;

  return length >= ABOUT_ME_MIN_CHARS
    ? null
    : `Please write at least ${ABOUT_ME_MIN_CHARS} characters about yourself, your teaching style and experience (${length} so far).`;
}
