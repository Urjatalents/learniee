import { NextResponse } from "next/server";
import type { z } from "zod";

/**
 * Reads the JSON body of a request and checks it against a zod schema.
 *
 *   const parsed = await parseJsonBody(req, loginSchema);
 *   if ("error" in parsed) return parsed.error;
 *   const { identifier, password } = parsed.data;
 *
 * - Not JSON / empty body  -> 400 "Invalid request body."
 * - Fails the schema       -> 400 with the FIRST problem's message as `error`
 *                             (same `{ error }` shape every route already uses),
 *                             plus `fieldErrors` ({ fieldName: message }) for forms.
 *
 * The messages come from the schema, so write them for the person using the app.
 */
export async function parseJsonBody<S extends z.ZodType>(
  req: Request,
  schema: S,
): Promise<{ data: z.output<S> } | { error: NextResponse }> {
  const raw: unknown = await req.json().catch(() => undefined);

  return parseValue(raw, schema);
}

/** Same check for a value you already have (e.g. a body that may be missing). */
export function parseValue<S extends z.ZodType>(
  raw: unknown,
  schema: S,
): { data: z.output<S> } | { error: NextResponse } {
  if (raw === undefined || raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return {
      error: NextResponse.json({ error: "Invalid request body." }, { status: 400 }),
    };
  }

  const result = schema.safeParse(raw);

  if (result.success) {
    return { data: result.data };
  }

  const fieldErrors: Record<string, string> = {};

  for (const issue of result.error.issues) {
    const key = issue.path.join(".") || "_";
    fieldErrors[key] ??= issue.message;
  }

  return {
    error: NextResponse.json(
      { error: result.error.issues[0]?.message ?? "Invalid request.", fieldErrors },
      { status: 400 },
    ),
  };
}

/** Like `parseJsonBody`, but a missing / empty body is treated as `{}` (for routes whose fields are all optional). */
export async function parseOptionalJsonBody<S extends z.ZodType>(
  req: Request,
  schema: S,
): Promise<{ data: z.output<S> } | { error: NextResponse }> {
  const raw: unknown = await req.json().catch(() => ({}));

  return parseValue(raw ?? {}, schema);
}
