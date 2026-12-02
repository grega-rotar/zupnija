/**
 * US-005: the UPN card on /daruj asks for the payer's name (optional) and the
 * amount, never the payer's address; the QR stays a valid UPN QR payload.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { givingFrom } from "@/lib/giving/donations";
import { parseUpnQr } from "@/lib/giving/upnqr";
import type { SETTINGS_QUERY_RESULT } from "@/sanity/types.generated";
import { slipPayload, UpnSlip } from "./UpnSlip";

const settings = {
  name: "Župnija Pirniče",
  address: { street: "Zgornje Pirniče 74b", postalCode: "1215", city: "Medvode" },
  donations: { iban: "SI56 0202 1026 2993 393", recipient: "Župnija Pirniče", purpose: "Dar za župnijo", bic: null, reference: null, intro: null },
} as unknown as SETTINGS_QUERY_RESULT;
const giving = givingFrom(settings, [], "2026-12-02")!;

describe("UPN card without the payer's address [unit]", () => {
  it("renders »Ime plačnika« and the amount, no street or city inputs", () => {
    const html = renderToStaticMarkup(<UpnSlip giving={giving} />);
    expect(html).toContain(">Ime plačnika</label>");
    expect(html).toContain(">Znesek</label>");
    expect(html).not.toMatch(/Ulica plačnika|Pošta in kraj plačnika|Naslov plačnika/);
    expect(html.match(/<input/g)).toHaveLength(2);
  });

  it("Ana Novak, 20,00, no address: a valid payload with an empty payer address", () => {
    const payload = slipPayload(giving, "Ana Novak", "20,00");
    const f = parseUpnQr(payload); // checks the header, field lengths and the checksum
    expect(f).toMatchObject({ payerName: "Ana Novak", payerStreet: "", payerCity: "", amount: "00000002000", name: "Župnija Pirniče", purpose: "Dar za župnijo" });
    const lines = payload.split("\n");
    expect(lines).toHaveLength(21);
    expect(Number(lines[19])).toBe(lines.slice(0, 19).join("\n").length + 1);
  });

  it("only a name, or nothing typed", () => {
    expect(parseUpnQr(slipPayload(giving, "Ana Novak", "")).amount).toBe("");
    expect(slipPayload(giving, "  ", "")).toBe(giving.payload);
    expect(parseUpnQr(slipPayload(giving, "", "20")).payerName).toBe("");
  });
});
