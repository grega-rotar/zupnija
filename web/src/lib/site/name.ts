/**
 * The parish's name (PRD US-001): "Župnija Pirniče", and nothing more. The
 * site never adds the "pod Šmarno …" suffix (the parish asked at the December 2026
 * meeting). The name in Nastavitve stays editable; `parishName` falls back to
 * the default and drops the phrase should it come back in an old value.
 */
export const PARISH_NAME = "Župnija Pirniče";

const SMARNA = /\s*pod\s+Šmarno\s+goro/giu;

/** The name to show: the settings name without the Šmarna gora suffix, else the default. */
export function parishName(settingsName?: string | null): string {
  const n = (settingsName ?? "").replace(SMARNA, "").trim();
  return n || PARISH_NAME;
}

/**
 * The From header of every mail: "Župnija Pirniče <address>". CONTACT_FROM_EMAIL
 * may be a bare address or already "Name <address>"; the name is always ours.
 */
export function mailFrom(env: string | undefined = process.env.CONTACT_FROM_EMAIL): string {
  const raw = (env ?? "").trim();
  const address = raw.match(/<([^>]+)>/)?.[1]?.trim() || raw || "spletna-stran@zupnija-pirnice.si";
  return `${PARISH_NAME} <${address}>`;
}
