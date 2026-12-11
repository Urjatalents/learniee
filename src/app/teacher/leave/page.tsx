import { redirect } from "next/navigation";

import {
  buildTabUrl,
  type RawSearchParams,
} from "@/features/shared/utils/tabRedirect";

/**
 * Kept so old links, bookmarks and notification deep links keep working.
 * Leave now lives in the "leave" tab of /teacher/reschedule (Leave and
 * Reschedule); any other query parameters are passed along.
 */
export default async function TeacherLeaveRedirectPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  redirect(buildTabUrl("/teacher/reschedule", "leave", await searchParams));
}
