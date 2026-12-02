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
import { submitContactForm } from "@/components/forms/actions";
import { PARISH, seedSettings } from "@/lib/forms/test-support";
import { clearDevOutbox, devOutbox } from "@/lib/mail";
import { submitIntentionRequest } from "@/lib/mase/requests";
import { submitSubscribe } from "@/lib/newsletter/form";
import { submitEnrolment } from "@/lib/verouk/enrolment";
import { resetDb } from "@/test/db";
import { seedParish, type SeededParish } from "@/test/seed";
import { listSubmissions, recipientWarning } from "./inbox";

let s: SeededParish;
const fd = (v: Record<string, string>) => {
  const f = new FormData();
  for (const [k, x] of Object.entries(v)) f.set(k, x);
  return f;
};
export const enrolment = (groupId: number) => ({
  email: "ana@example.com", status: "ne", sex: "decek", fatherFirstName: "Marko", fatherLastName: "Kralj", motherFirstName: "Ana", motherLastName: "Kralj",
  phone1: "041 123 456", email1: "ana@example.com", childFirstName: "Žiga", childLastName: "Kralj", birthDate: "2017-03-14", birthPlace: "Ljubljana",
  baptismDate: "2017-06-04", baptismParish: "Pirniče", patronSaint: "sv. Žiga", nameDay: "2. maj", address: "Cesta v Zbilje 1", postCode: "1215",
  postTown: "Medvode", homeParish: "Pirniče", grade: "4", groupId: String(groupId), activities: [], photoArchive: "da", photoPublish: "ne", rules: "da",
});

/** One successful submission of each of the four request forms. */
export async function submitFour(groupId: number) {
  expect((await submitContactForm({ status: "idle" }, fd({ name: "Ana Novak", email: "ana@example.com", subject: "Krst", message: "Pozdravljeni, rada bi se dogovorila za krst.", t: String(Date.now() - 10_000) }))).status).toBe("success");
  expect((await submitIntentionRequest({ name: "Ana", contact: "ana@example.com", text: "+ Franc Kralj", church: "marijino-vnebovzetje" }, { ip: "1.1.1.1" })).ok).toBe(true);
  expect((await submitEnrolment(enrolment(groupId), { ip: "1.1.1.2" })).ok).toBe(true);
  expect((await submitSubscribe(fd({ email: "ana@example.com", weekly: "on" }), "1.1.1.3")).ok).toBe(true);
}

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
