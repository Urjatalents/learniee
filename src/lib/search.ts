/**
 * The one matching rule for every in-app search box: case-insensitive, and
 * every word typed must appear in at least one of the fields (in any order),
 * so "john smith", "smith john" and "maths priya" all work.
 */
export function matchesSearch(query: string, ...fields: Array<string | null | undefined>): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);

  if (words.length === 0) return true;

  const text = fields.filter(Boolean).join(" ").toLowerCase().replace(/\s+/g, " ");

  return words.every((word) => text.includes(word));
}
