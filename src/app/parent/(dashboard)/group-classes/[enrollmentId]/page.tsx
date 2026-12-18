"use client";

import { use } from "react";

import ParentClassPage from "@/features/parent/components/my-classes/ParentClassPage";

/** One group class's page, opened from Group classes (the menu stays on Group classes). */
export default function ParentGroupClassPage({
  params,
  searchParams,
}: {
  params: Promise<{ enrollmentId: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { enrollmentId } = use(params);
  const { tab } = use(searchParams);

  return <ParentClassPage enrollmentId={enrollmentId} tab={tab} isGroupRoute />;
}
