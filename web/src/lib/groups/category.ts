/**
 * What kind of group it is (PRD US-012): for /zupnija's "Za otroke" and
 * "Sveti in odbori" and the filter on /zupnija/skupine (?kategorija=sveti).
 * Councils and committees (ŽPS, ŽGS …) are groups with category "sveti".
 * Client-safe.
 */
export const GROUP_CATEGORIES = ["otroci", "mladi", "odrasli", "sveti", "drugo"] as const;
export type GroupCategory = (typeof GROUP_CATEGORIES)[number];
export const DEFAULT_CATEGORY: GroupCategory = "drugo";

export const CATEGORY_LABEL: Record<GroupCategory, string> = {
  otroci: "Za otroke",
  mladi: "Mladi",
  odrasli: "Odrasli",
  sveti: "Sveti in odbori",
  drugo: "Drugo",
};

export const isCategory = (v: unknown): v is GroupCategory => (GROUP_CATEGORIES as readonly unknown[]).includes(v);
/** A stored value (or nothing) → its category; anything unknown is "drugo". */
export const categoryOf = (v: unknown): GroupCategory => (isCategory(v) ? v : DEFAULT_CATEGORY);

/** "vsebina", the placeholder of groups whose text the parish has not sent yet (ZUP-22), counts as no text. */
export function isPlaceholder(v: unknown): boolean {
  if (v == null) return true;
  if (typeof v === "string") return !v.trim() || v.trim().toLowerCase() === "vsebina";
  if (!Array.isArray(v)) return false;
  const words = v
    .flatMap((b) => (Array.isArray((b as { children?: unknown }).children) ? (b as { children: { text?: unknown }[] }).children : []))
    .map((c) => (typeof c.text === "string" ? c.text : ""))
    .join(" ")
    .trim()
    .toLowerCase();
  return !words || words === "vsebina";
}
