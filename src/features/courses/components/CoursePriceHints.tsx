"use client";

import { useEffect, useState } from "react";

import { parseGradeNumber } from "@/features/courses/utils/coursePricing";
import { TEACHER_SHARE } from "@/features/shared/utils/teacherRateShare";

interface Props {
  grade: string;
  price: string;
  isGroup: boolean;
}

/** Under the fee field: the platform average for the grade and what the teacher earns. */
export default function CoursePriceHints({ grade, price, isGroup }: Props) {
  const gradeNumber = parseGradeNumber(grade);
  const [result, setResult] = useState<{ grade: number; average: number | null } | null>(null);

  useEffect(() => {
    if (gradeNumber == null) return;

    const controller = new AbortController();

    fetch(`/api/teacher/course/price-average?grade=${encodeURIComponent(`Grade ${gradeNumber}`)}`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setResult({ grade: gradeNumber, average: data.average });
      })
      .catch(() => {
        // Only a hint: leave it hidden if it can't be loaded.
      });

    return () => controller.abort();
  }, [gradeNumber]);

  // Never show the previous grade's figure while the new one loads.
  const average = result && result.grade === gradeNumber ? result.average : null;
  const amount = Number(price);
  const earning = Number.isFinite(amount) && amount > 0 ? amount * TEACHER_SHARE : 0;

  return (
    <div className="space-y-1 text-sm">
      {average != null && (
        <p className="text-gray-500">
          Platform average for Grade {gradeNumber}: ₹{average.toLocaleString("en-IN")}/hour
        </p>
      )}
      <output htmlFor="field-price" className="block font-semibold text-gray-800">
        You earn ₹{earning.toLocaleString("en-IN", { maximumFractionDigits: 2 })} per session
        {isGroup ? " for each student" : ""}
      </output>
    </div>
  );
}
