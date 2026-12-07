import { initialCourseFormData, type CourseFormData } from "@/features/courses/types/course";

/**
 * Unsaved "Create course" form, kept in sessionStorage so an accidental Back,
 * refresh or navigation does not lose it. sessionStorage (not localStorage) on
 * purpose: it is private to this browser tab and is gone when the tab closes,
 * so a draft never leaks to the next person on a shared computer.
 * The image and video files cannot be stored this way; the teacher re-adds them.
 */
const PREFIX = "learniee:course-draft:v1:";

/** One draft per entry point: a normal course, or a group class (?type=group). */
export function courseDraftKey(kind: "course" | "group"): string {
  return `${PREFIX}${kind}`;
}

export function loadCourseDraft(key: string): Partial<CourseFormData> | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;

    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;

    // Keep only known fields of the right type, so an old or edited draft can never break the form.
    const draft: Record<string, unknown> = {};
    const initial = initialCourseFormData as unknown as Record<string, unknown>;

    for (const [field, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!(field in initial)) continue;
      if (Array.isArray(initial[field]) ? Array.isArray(value) : typeof value === typeof initial[field]) {
        draft[field] = value;
      }
    }

    return Object.keys(draft).length ? (draft as Partial<CourseFormData>) : null;
  } catch {
    return null;
  }
}

export function saveCourseDraft(key: string, data: CourseFormData): void {
  try {
    // Nothing typed yet (only the auto-filled IITian flag): no draft worth keeping.
    const untouched =
      JSON.stringify({ ...data, isIITian: false }) ===
      JSON.stringify({ ...initialCourseFormData, isIITian: false });

    if (untouched) {
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, JSON.stringify(data));
    }
  } catch {
    // Storage full or blocked (private mode): the draft is a convenience, never an error.
  }
}

export function clearCourseDraft(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // ignore
  }
}
