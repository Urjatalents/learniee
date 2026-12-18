"use client";

import { use } from "react";

import ParentClassPage from "@/features/parent/components/my-classes/ParentClassPage";

/** One course's page under My classes (shared with the Group classes route). */
export default function ParentMyClassPage({
  params,
  searchParams,
}: {
  params: Promise<{ enrollmentId: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { enrollmentId } = use(params);
  const { tab } = use(searchParams);

  return <ParentClassPage enrollmentId={enrollmentId} tab={tab} />;
}
