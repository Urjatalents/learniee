/**
 * Billing-entity details shown on the printable invoice. Every value is read
 * from a `NEXT_PUBLIC_COMPANY_*` env var (not secrets — the same details print
 * on any receipt), so the registered name, address and GSTIN change without a
 * code change. They are baked in at build time: rebuild after editing them.
 *
 *   NEXT_PUBLIC_COMPANY_LEGAL_NAME   registered business name (invoice heading)
 *   NEXT_PUBLIC_COMPANY_ADDRESS      registered address; separate lines with "|"
 *   NEXT_PUBLIC_COMPANY_GSTIN        GSTIN; leave blank until registered (line hidden)
 *
 * The name falls back to "Learniee" so the invoice never renders without a
 * heading; the address and GSTIN have no made-up fallback — blank means hidden.
 */
function env(value: string | undefined): string {
  return (value ?? "").trim();
}

export const COMPANY_INFO = {
  legalName: env(process.env.NEXT_PUBLIC_COMPANY_LEGAL_NAME) || "Learniee",
  tagline: env(process.env.NEXT_PUBLIC_COMPANY_TAGLINE) || "Online Tuition Platform",
  addressLines: env(process.env.NEXT_PUBLIC_COMPANY_ADDRESS)
    .split("|")
    .map((line) => line.trim())
    .filter(Boolean),
  email: env(process.env.NEXT_PUBLIC_COMPANY_SUPPORT_EMAIL) || "support@learniee.com",
  phone: env(process.env.NEXT_PUBLIC_COMPANY_PHONE),
  website: env(process.env.NEXT_PUBLIC_COMPANY_WEBSITE) || "www.learniee.com",
  /** Upper-cased; omitted from the invoice when blank. */
  gstin: env(process.env.NEXT_PUBLIC_COMPANY_GSTIN).toUpperCase(),
};
