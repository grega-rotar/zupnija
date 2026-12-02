/**
 * US-015: every public form mails the parish inbox once per successful
 * submission and is stored for the editor's Sporočila. Without a recipient
 * the submission is still stored, and Sporočila says "Nastavite prejemnika
 * sporočil". (US-016 adds the event and group signups: all-forms-mail covers
 * all six in lib/forms/signup.test.tsx.)
 */
import { prerender } from "react-dom/static";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db, schema } from "@/db";
import { fd, PARISH, seedSettings, submitFour } from "@/lib/forms/test-support";
import { clearDevOutbox, devOutbox } from "@/lib/mail";
import { submitIntentionRequest } from "@/lib/mase/requests";
import { submitContactForm } from "@/components/forms/actions";
import { resetDb } from "@/test/db";
import { seedParish, type SeededParish } from "@/test/seed";
import { listSubmissions, recipientWarning } from "./inbox";

let s: SeededParish;
beforeEach(async () => {
  await resetDb();
  s = await seedParish(db);
  clearDevOutbox();
});

describe("every form mails the parish and is stored [db]", () => {
  it("contact, intention request, Verouk enrolment, newsletter signup: one mail each to the recipient, each stored", async () => {
    await seedSettings();
    await submitFour(s.groups.g46);
    const toParish = devOutbox().filter((m) => m.to === PARISH);
    expect(toParish).toHaveLength(4);
    const stored = await listSubmissions();
    expect(stored.map((x) => x.form).sort()).toEqual(["kontakt", "namen", "obvestila", "vpis"]);
    expect(stored.every((x) => x.mailedTo === PARISH)).toBe(true);
    expect(stored.find((x) => x.form === "kontakt")).toMatchObject({ replyTo: "ana@example.com", subject: "[Spletna stran] Krst" });
    expect(await recipientWarning()).toBeNull();
  });

  it("without contactFormRecipient the parish e-mail is used", async () => {
    await seedSettings({ contactFormRecipient: undefined });
    await submitFour(s.groups.g46);
    expect(devOutbox().filter((m) => m.to === "info@example.com")).toHaveLength(4);
  });

  it("no recipient at all: still stored (the contact form too), and Sporočila warns", async () => {
    await seedSettings({ contactFormRecipient: undefined, email: undefined });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await submitFour(s.groups.g46);
    expect(devOutbox().filter((m) => m.subject.startsWith("[Spletna stran]") || m.subject.startsWith("Prošnja") || m.subject.startsWith("Vpis") || m.subject.startsWith("Prijava"))).toHaveLength(0);
    const stored = await listSubmissions();
    expect(stored).toHaveLength(4);
    expect(stored.every((x) => x.mailedTo === null)).toBe(true);
    expect(await recipientWarning()).toBe("Nastavite prejemnika sporočil");
    const { InboxScreen } = await import("@/components/admin/inbox/InboxScreen");
    const html = await new Response((await prerender(<InboxScreen items={stored} warning={await recipientWarning()} />)).prelude).text();
    expect(html).toContain("Nastavite prejemnika sporočil");
    expect(html).toContain("ni poslano po e-pošti");
  });

  it("the honeypot and the rate limit still hold: nothing stored, nothing mailed", async () => {
    await seedSettings();
    expect((await submitIntentionRequest({ name: "Bot", contact: "x@example.com", text: "spam", website: "http://spam" }, { ip: "9.9.9.9" })).ok).toBe(true);
    expect((await submitContactForm({ status: "idle" }, fd({ name: "Bot", email: "b@example.com", message: "spam spam spam", website: "x", t: "0" }))).status).toBe("success");
    expect(await db.select().from(schema.formSubmissions)).toHaveLength(0);
    expect(devOutbox()).toHaveLength(0);
  });
});
