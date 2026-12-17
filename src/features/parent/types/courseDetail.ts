export interface ParentCourseDetailTeacher {
  id: string;
  firstName: string;
  lastName: string;
  visibleName: string | null;
  aboutMe: string | null;
  city: string | null;
  country: string | null;
  photoUrl: string | null;
  introVideoUrl: string | null;
  /**
   * The teacher's own overall average rating across every review
   * they've received (see getTeacherRatingSummary in
   * review.service.ts) — null when they have none yet.
   */
  averageRating: number | null;
  reviewCount: number;
}

export interface ParentCourseDetail {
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
  language: string | null;
  frequency: string | null;

  courseTitle: string | null;
  objective: string | null;
  description: string | null;

  modules: string | null;
  courseTags: string | null;
  price: string | null;
  /** Group classes only (type "Group"). */
  groupMaxStudents?: number | null;
  /** Teacher's waitlist limit (2 to 5); null on groups from before the waitlist existed. */
  groupWaitlistLimit?: number | null;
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
  /** Seats already taken in the group (added by the detail API). */
  groupSeatsTaken?: number;
  /** Parents queued on the waitlist, and seats held for an unexpired offer. */
  groupWaitlistCount?: number;
  groupOfferedSeats?: number;

  thumbnailUrl: string | null;
  introVideoUrl: string | null;

  status: "APPROVED";
  createdAt: string;

  teacher: ParentCourseDetailTeacher;
  /** True once the teacher has closed this group class. */
  groupClosed?: boolean;
}

