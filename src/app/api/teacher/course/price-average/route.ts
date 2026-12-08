import { NextResponse } from "next/server";

import { requireVerifiedCognitoAuth } from "@/lib/verifiedCognitoAuth";
import { getAverageHourlyRate } from "@/features/courses/server/priceAverage.service";

/** GET ?grade=Grade%208 — the platform's average parent fee per hour for that grade. */
export async function GET(req: Request) {
  try {
    const auth = await requireVerifiedCognitoAuth(req, "teacher");

    if ("error" in auth) {
      return auth.error;
    }

    const grade = new URL(req.url).searchParams.get("grade");

    return NextResponse.json({ average: await getAverageHourlyRate(grade) });
  } catch (error) {
    console.error("Teacher price average GET error:", error);

    return NextResponse.json(
      { error: "Failed to fetch the average price." },
      { status: 500 },
    );
  }
}
