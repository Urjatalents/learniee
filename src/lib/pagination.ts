/**
 * Opt-in cursor pagination for list API routes.
 *
 *   GET /api/parent/invoices?limit=50            -> first 50 + `nextCursor`
 *   GET /api/parent/invoices?limit=50&cursor=ID  -> the next 50
 *   GET /api/parent/invoices                     -> everything (old behaviour)
 *
 * Rows must be ordered by a stable key; the cursor is the id of the last row
 * already received (Prisma `cursor` + `skip: 1`).
 */
export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 200;

export interface PageParams {
  /** Undefined = no pagination requested, return every row. */
  limit?: number;
  cursor?: string;
}

export function parsePageParams(req: Request): PageParams {
  const { searchParams } = new URL(req.url);
  const rawLimit = searchParams.get("limit");

  if (rawLimit === null) {
    return {};
  }

  const parsed = Math.floor(Number(rawLimit));
  const limit = Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, MAX_PAGE_SIZE) : DEFAULT_PAGE_SIZE;
  const cursor = searchParams.get("cursor")?.trim().slice(0, 128) || undefined;

  return { limit, cursor };
}

/** Prisma `findMany` options for a page: one extra row tells us whether more exist. */
export function pageArgs({ limit, cursor }: PageParams) {
  if (limit === undefined) {
    return {};
  }

  return {
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  };
}

/** Trims the extra row and returns the cursor for the next page (null = last page). */
export function toPage<T extends { id: string }>(rows: T[], { limit }: PageParams) {
  if (limit === undefined || rows.length <= limit) {
    return { items: rows, nextCursor: null as string | null };
  }

  const items = rows.slice(0, limit);

  return { items, nextCursor: items[items.length - 1].id };
}
