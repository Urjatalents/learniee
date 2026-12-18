"use client";

import { useCallback, useEffect, useState } from "react";

import type { CourseFormData } from "@/features/courses/types/course";
import { useAutoRefresh } from "@/features/shared/hooks/useAutoRefresh";
import { isBackgroundRefresh } from "@/lib/refreshBus";

export interface Course {
  id: string;
  teacherId: string;

  category: string | null;
  timeSlot: string | null;

  subject: string | null;
  grade: string | null;
  board: string | null;
  experience: string | null;

  duration: string | null;
  type: string | null;
  groupMaxStudents?: number | null;
  groupPricePerCycle?: string | null;
  groupDays?: number[] | null;
  groupTime?: string | null;
  groupMode?: string | null;
  groupJoinMode?: string | null;
  groupStartDate?: string | null;
  groupEndDate?: string | null;
  groupKind?: string | null;
  groupRecurrence?: string | null;
  groupAgeMin?: number | null;
  groupAgeMax?: number | null;
  groupRegStartDate?: string | null;
  groupRegEndDate?: string | null;
  /** Seats already taken (group classes). */
  groupSeatsTaken?: number;
  /** Name, photo and rating shown on the course card. */
  teacher?: {
    firstName: string;
    lastName: string;
    visibleName: string | null;
    photoUrl: string | null;
    averageRating: number | null;
  } | null;
  /** True for the logged-in teacher's own courses. */
  isOwn?: boolean;
  language: string | null;
  frequency: string | null;
  status: string | null;
  courseTitle: string | null;
  rating: number | null;
  objective: string | null;
  description: string | null;

  modules: string | null;
  courseTags: string | null;
  price: string | null;

  thumbnailKey: string | null;
  introVideoKey: string | null;
  /** Presigned image / intro-video URLs added by GET /api/teacher/course. */
  thumbnailUrl?: string | null;
  introVideoUrl?: string | null;

  createdAt: string;
  updatedAt: string;

  /** ACTIVE enrollments in this course (added by GET /api/teacher/course). */
  activeStudents?: number;
  /** Enrollments still in progress; deleting the course is refused while this is above 0. */
  liveEnrollments?: number;
}

export function useTeacherCourses() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const loadCourses = useCallback(async () => {
    try {
      if (!isBackgroundRefresh()) setLoading(true);
      setError("");

      const res = await fetch("/api/teacher/course", {
        method: "GET",
        cache: "no-store",
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(
          data.error || "Failed to load courses.",
        );
      }

      setCourses(data.courses ?? []);
    } catch (err) {
      console.error("Load courses error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Failed to load courses.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCourses();
  }, [loadCourses]);

  useAutoRefresh(() => loadCourses(), { paths: ["/api/teacher/course"] });

  async function createCourse(formData: CourseFormData) {
    try {
      setSaving(true);
      setError("");

      const res = await fetch("/api/teacher/course", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(formData),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(
          data.error || "Failed to create course.",
        );
      }

      setCourses((prev) => [
        data.course,
        ...prev,
      ]);

      return data.course;
    } catch (err) {
      console.error("Create course error:", err);

      const message =
        err instanceof Error
          ? err.message
          : "Failed to create course.";

      setError(message);

      throw err;
    } finally {
      setSaving(false);
    }
  }

  async function deleteCourse(courseId: string) {
    const res = await fetch(`/api/teacher/course/${courseId}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      throw new Error(data.error || "Failed to delete course.");
    }

    setCourses((prev) => prev.filter((c) => c.id !== courseId));
  }

  return {
    courses,
    loading,
    saving,
    error,
    createCourse,
    deleteCourse,
    reloadCourses: loadCourses,
  };
}