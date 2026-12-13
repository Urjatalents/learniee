/**
 * Homework overview helpers shared by the Parent and Teacher "Homework" tabs:
 * which tab an item belongs to, and grouping items by course, then student.
 */

export type HomeworkTabKey = "pending" | "submitted" | "reviewed";

export const HOMEWORK_TABS: { key: HomeworkTabKey; label: string }[] = [
  { key: "pending", label: "Pending" },
  { key: "submitted", label: "Submitted" },
  { key: "reviewed", label: "Reviewed" },
];

export interface GroupableHomework {
  id: string;
  courseId: string;
  courseTitle: string | null;
  subject: string | null;
  studentId: string;
  studentName: string;
  submission: { status: "SUBMITTED" | "REVIEWED" } | null;
}

export interface HomeworkStudentGroup<T> {
  studentId: string;
  studentName: string;
  items: T[];
}

export interface HomeworkCourseGroup<T> {
  courseId: string;
  courseTitle: string;
  students: HomeworkStudentGroup<T>[];
}

/** Pending = nothing submitted yet, Submitted = waiting for the teacher, Reviewed = done. */
export function homeworkTabOf(item: Pick<GroupableHomework, "submission">): HomeworkTabKey {
  if (!item.submission) return "pending";

  return item.submission.status === "REVIEWED" ? "reviewed" : "submitted";
}

export function countHomeworkByTab(items: Pick<GroupableHomework, "submission">[]): Record<HomeworkTabKey, number> {
  const counts: Record<HomeworkTabKey, number> = { pending: 0, submitted: 0, reviewed: 0 };

  for (const item of items) counts[homeworkTabOf(item)] += 1;

  return counts;
}

export function homeworkCourseLabel(item: Pick<GroupableHomework, "courseTitle" | "subject">): string {
  return item.courseTitle || item.subject || "Course";
}

/**
 * Items of one tab grouped course -> student. Input order (newest first) is kept
 * inside a student. `seed` adds courses that have no items yet, so a teacher can
 * still assign new homework under them.
 */
export function groupHomework<T extends GroupableHomework>(
  items: T[],
  tab: HomeworkTabKey,
  seed: { courseId: string; courseTitle: string }[] = [],
): HomeworkCourseGroup<T>[] {
  const courses = new Map<string, { title: string; students: Map<string, HomeworkStudentGroup<T>> }>();

  for (const s of seed) {
    if (!courses.has(s.courseId)) courses.set(s.courseId, { title: s.courseTitle, students: new Map() });
  }

  for (const item of items) {
    if (homeworkTabOf(item) !== tab) continue;

    let course = courses.get(item.courseId);

    if (!course) {
      course = { title: homeworkCourseLabel(item), students: new Map() };
      courses.set(item.courseId, course);
    }

    let student = course.students.get(item.studentId);

    if (!student) {
      student = { studentId: item.studentId, studentName: item.studentName, items: [] };
      course.students.set(item.studentId, student);
    }

    student.items.push(item);
  }

  return [...courses.entries()]
    .map(([courseId, c]) => ({
      courseId,
      courseTitle: c.title,
      students: [...c.students.values()].sort((a, b) => a.studentName.localeCompare(b.studentName)),
    }))
    .sort((a, b) => a.courseTitle.localeCompare(b.courseTitle));
}
