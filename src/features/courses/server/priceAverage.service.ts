import { prisma } from "@/lib/prisma";
import { getStandardPrice, parseGradeNumber } from "@/features/courses/utils/coursePricing";
import { isGroupType } from "@/features/courses/utils/groupClass";
import { sessionLengthForCourse } from "@/features/shared/utils/sessionLength";

/**
 * Average hourly parent fee of approved one-to-one courses for a grade (a grade
 * range counts under its highest grade). With no such course yet, the standard
 * grade rate is returned. Null for an unrecognised grade.
 */
export async function getAverageHourlyRate(grade: string | null): Promise<number | null> {
  const gradeNumber = parseGradeNumber(grade);
  if (gradeNumber == null) return null;

  const courses = await prisma.course.findMany({
    where: { status: "APPROVED", price: { gt: 0 }, grade: { endsWith: String(gradeNumber) } },
    select: { grade: true, price: true, duration: true, type: true },
  });

  const hourlyRates = courses
    // `endsWith` also matches "Grade 11" for grade 1, so check the parsed number.
    .filter((c) => !isGroupType(c.type) && parseGradeNumber(c.grade) === gradeNumber)
    .map((c) => (Number(c.price) * 60) / sessionLengthForCourse(c.duration));

  if (hourlyRates.length === 0) return getStandardPrice(grade, false);

  return Math.round(hourlyRates.reduce((sum, rate) => sum + rate, 0) / hourlyRates.length);
}
