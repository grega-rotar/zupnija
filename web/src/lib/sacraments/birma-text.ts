/** "Sveta birma", "birmanci", "Srečanje staršev birmancev": text about birma (US-009). Client-safe. */
export const isBirmaText = (v: unknown): boolean => typeof v === "string" && /\bbirm/i.test(v);
