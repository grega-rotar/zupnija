/** Shared setup for the public forms' tests: the parish inbox in Nastavitve. */
import { expect } from "vitest";
import { db, schema } from "@/db";
import { submitContactForm } from "@/components/forms/actions";
import { submitIntentionRequest } from "@/lib/mase/requests";
import { submitSubscribe } from "@/lib/newsletter/form";
import { submitEnrolment } from "@/lib/verouk/enrolment";

export const PARISH = "zupnija@example.com";

export async function seedSettings(extra: Record<string, unknown> = {}): Promise<void> {
  await db.insert(schema.content).values({
    id: "settings",
    type: "settings",
    data: {
      _id: "settings",
      _type: "settings",
      name: "Župnija Pirniče",
      email: "info@example.com",
      contactFormRecipient: PARISH,
      emergencyContact: { label: "Za bolniško maziljenje in pogreb", phone: "041 604 422" },
      ...extra,
    },
  });
}

export const fd = (v: Record<string, string>) => {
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

