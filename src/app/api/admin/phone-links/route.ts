import { NextRequest, NextResponse } from "next/server";

import { actorFromTokenPayload } from "@/features/shared/server/activityLog.service";
import {
  applyPhoneLinkAction,
  listPhoneLinks,
  PhoneLinkError,
} from "@/features/admin/server/phoneLinks.service";
import { PHONE_LINK_ROLES, type PhoneLinkAction, type PhoneLinkRole } from "@/features/admin/types/phoneLinks";
import { requireAdmin } from "@/lib/verifyAdmin";

/**
 * Admin "Phone & email links" (Dec 2026). GET lists every phone↔email↔account
 * link with the problems found; POST applies one correction. Admin only,
 * signature-verified (`requireAdmin`): it changes who can log in by phone.
 */

const isRole = (v: unknown): v is PhoneLinkRole =>
  typeof v === "string" && (PHONE_LINK_ROLES as readonly string[]).includes(v);
const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 100;

function parseAction(body: unknown): PhoneLinkAction | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;

  switch (b.action) {
    case "unlink":
    case "repair":
    case "sync-profile":
      return isId(b.linkId) ? { action: b.action, linkId: b.linkId } : null;
    case "set-verified":
      return isId(b.linkId) && typeof b.verified === "boolean"
        ? { action: "set-verified", linkId: b.linkId, verified: b.verified }
        : null;
    case "link":
      return isRole(b.role) && isId(b.accountId) && typeof b.phone === "string"
        ? {
            action: "link",
            role: b.role,
            accountId: b.accountId,
            phone: b.phone,
            verified: b.verified === true,
            syncProfile: b.syncProfile === true,
          }
        : null;
    case "move":
      return isId(b.linkId) && isRole(b.role) && isId(b.accountId)
        ? { action: "move", linkId: b.linkId, role: b.role, accountId: b.accountId }
        : null;
    default:
      return null;
  }
}

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    return NextResponse.json(await listPhoneLinks());
  } catch (err) {
    console.error("admin phone-links GET failed:", err);
    return NextResponse.json({ error: "Failed to load phone links." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const action = parseAction(body);
  if (!action) return NextResponse.json({ error: "Invalid request." }, { status: 400 });

  try {
    await applyPhoneLinkAction(
      action,
      actorFromTokenPayload({
        sub: String(admin.sub),
        email: typeof admin.email === "string" ? admin.email : undefined,
        given_name: typeof admin.given_name === "string" ? admin.given_name : undefined,
        family_name: typeof admin.family_name === "string" ? admin.family_name : undefined,
      }),
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof PhoneLinkError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("admin phone-links POST failed:", err);
    return NextResponse.json({ error: "Failed to update the phone link." }, { status: 500 });
  }
}
