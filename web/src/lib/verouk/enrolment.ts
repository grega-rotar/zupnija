/**
 * Online Verouk enrolment (US-006): parents fill /verouk/vpis, the row lands
 * in catechesis_enrolments with a number "V-2026-0001", the parish gets one
 * mail and every parent e-mail a confirmation. The editor lists them under
 * Verouk → Vpisi and exports CSV.
 *
 * Enrolment can be closed: app_settings "verouk.enrolmentOpen" = "false"
 * (the switch on the Vpisi tab, action `enrolment.setOpen`). Missing = open.
 */
import "server-only";
import { asc, desc, eq, like, sql } from "drizzle-orm";
import { z } from "zod";
import { db as defaultDb, schema, type Db } from "@/db";
import { defineAction } from "@/lib/admin/engine";
import { now } from "@/lib/clock";
import { formatDate } from "@/lib/dates";
import { mailParish } from "@/lib/forms/parish";
import { CHECK_FIELDS, fields, submitPublicForm, type FormResult } from "@/lib/forms/public";
import { sendMail } from "@/lib/mail";

const e = schema.catechesisEnrolments;
export const OPEN_KEY = "verouk.enrolmentOpen";

export const ACTIVITIES = ["ministranti", "pevski_zbor", "skavti"] as const;
export type Activity = (typeof ACTIVITIES)[number];
export const ACTIVITY_LABEL: Record<Activity, string> = { ministranti: "Ministranti", pevski_zbor: "Otroški pevski zbor", skavti: "Skavti" };

// ── School year ─────────────────────────────────────────────────────────────
/** From June on, enrolment is for the year that starts in September: "2026/2027". */
export function schoolYear(d: Date = now()): string {
  const y = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Ljubljana", year: "numeric" }).format(d));
  const m = Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Ljubljana", month: "numeric" }).format(d));
  return m >= 6 ? `${y}/${y + 1}` : `${y - 1}/${y}`;
}

/** "2026/2027" → "2026/27" */
export const shortYear = (sy: string) => sy.replace(/^(\d{4})\/\d{2}(\d{2})$/, "$1/$2");

export const closedMessage = (sy = schoolYear()) => `Vpisi za šolsko leto ${shortYear(sy)} so zaprti.`;

export async function isEnrolmentOpen(dbx: Db = defaultDb): Promise<boolean> {
  const [row] = await dbx.select().from(schema.appSettings).where(eq(schema.appSettings.key, OPEN_KEY));
  return row?.value !== "false";
}

// ── The form ────────────────────────────────────────────────────────────────
// Field for field the parish's Google Form "Vpis v veroučno šolo župnije
// Pirniče" (pages 1 and 2), then the parents' contacts and the consents.

export const STATUSES = ["da", "ne", "sprememba"] as const;
export type EnrolmentStatus = (typeof STATUSES)[number];
export const STATUS_LABEL: Record<EnrolmentStatus, string> = {
  da: "DA, otrok je že vpisan",
  ne: "NE, tokrat otroka vpisujem prvič",
  sprememba: "Otrok je že vpisan, vendar želim spremeniti določene podatke.",
};
/** Short form for the editor's list and the mails. */
export const STATUS_SHORT: Record<EnrolmentStatus, string> = { da: "že vpisan", ne: "nov vpis", sprememba: "sprememba podatkov" };

export const SEXES = ["decek", "deklica"] as const;
export type Sex = (typeof SEXES)[number];
export const SEX_LABEL: Record<Sex, string> = { decek: "Deček", deklica: "Deklica" };

const ORDINALS = ["prvi", "drugi", "tretji", "četrti", "peti", "šesti", "sedmi", "osmi", "deveti"];
export const GRADE_OPTIONS = ORDINALS.map((o, i) => ({ value: String(i + 1), label: `${i + 1}. (${o})` }));

const oneOf = <T extends string>(allowed: readonly [T, ...T[]], message: string) =>
  z.preprocess((v) => (typeof v === "string" ? v : ""), z.enum(allowed, { error: message }));

export const enrolmentSchema = z
  .object({
    // Page 1
    email: fields.email(),
    childFirstName: fields.text("Vpišite ime otroka.", 80),
    childLastName: fields.text("Vpišite priimek otroka.", 80),
    grade: z.preprocess((v) => Number(v), z.number({ error: "Izberite razred." }).int("Izberite razred.").min(1, "Izberite razred.").max(9, "Izberite razred.")),
    status: oneOf(STATUSES, "Izberite odgovor."),
    // Page 2: Biografski podatki
    sex: oneOf(SEXES, "Izberite spol."),
    birthDate: fields.date("Datum rojstva ni pravilen.", { past: "Datum rojstva ni pravilen." }),
    birthPlace: fields.text("Vpišite kraj rojstva.", 120),
    baptismDate: fields.date("Datum krsta ni pravilen.", { past: "Datum krsta ni pravilen." }),
    baptismParish: fields.text("Vpišite župnijo krsta.", 120),
    patronSaint: fields.text("Vpišite otrokovega nebeškega zavetnika.", 120),
    nameDay: fields.text("Vpišite, kdaj ima otrok god.", 80),
    address: fields.text("Vpišite ulico in hišno številko.", 200),
    postCode: fields.text("Vpišite poštno številko.", 10),
    postTown: fields.text("Vpišite pošto.", 80),
    homeParish: fields.text("Vpišite, iz katere župnije prihaja otrok.", 120),
    fatherFirstName: fields.optional(60),
    fatherLastName: fields.optional(60),
    motherFirstName: fields.text("Vpišite ime matere.", 60),
    motherLastName: fields.text("Vpišite priimek matere.", 60),
    motherMaidenName: fields.optional(60),
    // Contacts, group, consents
    fatherEmail: fields.optionalEmail(),
    fatherPhone: fields.optionalPhone(),
    motherEmail: fields.optionalEmail(),
    motherPhone: fields.optionalPhone(),
    groupId: z.preprocess((v) => (v === "" || v == null ? undefined : Number(v)), z.number().int().optional()),
    activities: fields.many(ACTIVITIES),
    photoArchive: fields.checkbox(),
    photoPublish: fields.checkbox(),
    rules: fields.checkbox().refine((v) => v, "Za vpis potrdite pravila veroučne šole."),
    notes: fields.optional(1000),
  })
  .superRefine((p, ctx) => {
    if ((p.fatherEmail || p.fatherPhone || p.fatherLastName) && !p.fatherFirstName)
      ctx.addIssue({ code: "custom", path: ["fatherFirstName"], message: "Vpišite ime očeta." });
  });

type Parsed = z.output<typeof enrolmentSchema>;
/** What is stored: the form plus the parents' full names (the editor's list and older rows use these). */
export type EnrolmentData = Partial<Parsed> & {
  fatherName?: string;
  motherName?: string;
  activities?: Activity[];
};

const fullName = (first?: string, last?: string) => [first, last].filter(Boolean).join(" ") || undefined;

/** Fields the form keeps after a successful submit ("Dodaj še enega otroka"). */
export const PARENT_FIELDS = [
  "email",
  "address",
  "postCode",
  "postTown",
  "homeParish",
  "fatherFirstName",
  "fatherLastName",
  "fatherEmail",
  "fatherPhone",
  "motherFirstName",
  "motherLastName",
  "motherMaidenName",
  "motherEmail",
  "motherPhone",
] as const;

async function nextNumber(dbx: Db, year: number): Promise<string> {
  const prefix = `V-${year}-`;
  const [last] = await dbx.select({ n: e.number }).from(e).where(like(e.number, `${prefix}%`)).orderBy(desc(e.number)).limit(1);
  const n = last ? Number(last.n.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(n).padStart(4, "0")}`;
}

const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} in ${xs[xs.length - 1]}`);

export async function submitEnrolment(data: FormData | Record<string, unknown>, opts: { ip?: string; dbx?: Db } = {}): Promise<FormResult> {
  const dbx = opts.dbx ?? defaultDb;
  if (!(await isEnrolmentOpen(dbx))) return { ok: false, status: 409, message: closedMessage(), fieldErrors: {} };

  return submitPublicForm({
    form: "verouk",
    schema: enrolmentSchema,
    data,
    thanks: "Hvala, vpis je oddan.",
    ip: opts.ip,
    dbx,
    handle: async (p) => {
      const group = p.groupId ? (await dbx.select().from(schema.catechesisGroups).where(eq(schema.catechesisGroups.id, p.groupId)))[0] : undefined;
      const groups = await dbx.select({ id: schema.catechesisGroups.id }).from(schema.catechesisGroups).limit(1);
      if (groups.length && !group) return { ok: false, message: CHECK_FIELDS, fieldErrors: { groupId: "Izberite skupino." } };

      const childName = `${p.childFirstName} ${p.childLastName}`;
      const sy = schoolYear();
      const year = Number(sy.slice(0, 4));
      const { rules, ...rest } = p;
      const fatherName = fullName(p.fatherFirstName, p.fatherLastName);
      const motherName = fullName(p.motherFirstName, p.motherLastName);
      const record = { ...rest, fatherName, motherName, rulesAccepted: rules, groupName: group?.name ?? null };

      // The number is unique; two parents at the same second retry once.
      let number = "";
      for (let attempt = 0; attempt < 3 && !number; attempt++) {
        const candidate = await nextNumber(dbx, year);
        try {
          await dbx.insert(e).values({ number: candidate, schoolYear: sy, childName, grade: p.grade, groupId: group?.id ?? null, data: record, createdAt: now() });
          number = candidate;
        } catch (err) {
          if (attempt === 2) throw err;
        }
      }

      const parents = [
        fatherName ? `Oče: ${fatherName}${[p.fatherEmail, p.fatherPhone].filter(Boolean).map((x) => `, ${x}`).join("")}` : null,
        `Mati: ${motherName}${p.motherMaidenName ? ` (roj. ${p.motherMaidenName})` : ""}${[p.motherEmail, p.motherPhone].filter(Boolean).map((x) => `, ${x}`).join("")}`,
      ].filter(Boolean);
      const summary: Array<[string, string | null | undefined]> = [
        ["Številka vpisa", number],
        ["Otrok", `${childName} (${SEX_LABEL[p.sex].toLowerCase()})`],
        ["Vpis", STATUS_SHORT[p.status]],
        ["Rojen(a)", `${formatDate(p.birthDate)}, ${p.birthPlace}`],
        ["Krst", `${formatDate(p.baptismDate)}, ${p.baptismParish}`],
        ["Zavetnik", `${p.patronSaint}, god ${p.nameDay}`],
        ["Naslov", `${p.address}, ${p.postCode} ${p.postTown}`],
        ["Župnija", p.homeParish],
        ["E-pošta", p.email],
        ["Razred", `${p.grade}.`],
        ["Skupina", group?.name],
        ["Dejavnosti", p.activities.map((a) => ACTIVITY_LABEL[a]).join(", ") || null],
        ["Fotografije za arhiv", p.photoArchive ? "da" : "ne"],
        ["Objava fotografij", p.photoPublish ? "da" : "ne"],
      ];

      await mailParish(`Vpis k verouku: ${childName}, ${p.grade}. razred`, summary, [...parents, p.notes ? `\nOpomba: ${p.notes}` : ""].join("\n").trim());

      const emails = [...new Set([p.email, p.fatherEmail, p.motherEmail].filter((x): x is string => !!x))];
      for (const to of emails) {
        await sendMail({
          to,
          subject: "Potrdilo o vpisu k verouku",
          text: [
            "Pozdravljeni,",
            "",
            `prejeli smo vpis k verouku za šolsko leto ${shortYear(sy)}. Številka vpisa: ${number}.`,
            "",
            ...summary.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`),
            "",
            "Če je kaj narobe, odgovorite na to sporočilo ali pokličite župnišče.",
            "",
            "Župnija Pirniče",
          ].join("\n"),
        });
      }

      const keep = Object.fromEntries(PARENT_FIELDS.map((k) => [k, (p[k] as string | undefined) ?? ""]));
      return {
        ok: true,
        message: `Hvala, vpis je oddan. Potrdilo smo poslali na ${list(emails)}. Številka vpisa je ${number}.`,
        values: keep,
      };
    },
  });
}

// ── Reading (editor) ────────────────────────────────────────────────────────
export type EnrolmentView = {
  id: number;
  number: string;
  schoolYear: string;
  createdAt: string;
  childName: string;
  grade: number;
  group: string | null;
  data: EnrolmentData & { groupName?: string | null; rulesAccepted?: boolean };
};

export async function listEnrolments(dbx: Db = defaultDb): Promise<EnrolmentView[]> {
  const rows = await dbx
    .select({ row: e, group: schema.catechesisGroups.name })
    .from(e)
    .leftJoin(schema.catechesisGroups, eq(schema.catechesisGroups.id, e.groupId))
    .orderBy(asc(e.grade), asc(e.childName), asc(e.id));
  return rows.map(({ row, group }) => {
    const data = row.data as EnrolmentView["data"];
    return {
      id: row.id,
      number: row.number,
      schoolYear: row.schoolYear,
      createdAt: row.createdAt.toISOString(),
      childName: row.childName,
      grade: row.grade,
      group: group ?? data.groupName ?? null,
      data,
    };
  });
}

export async function countEnrolments(dbx: Db = defaultDb): Promise<number> {
  const [row] = await dbx.select({ n: sql<number>`count(*)::int` }).from(e);
  return row?.n ?? 0;
}

const CSV_COLUMNS: Array<[string, (v: EnrolmentView) => string | number | null | undefined]> = [
  ["Številka", (v) => v.number],
  ["Oddano", (v) => formatDate(v.createdAt.slice(0, 10))],
  ["Šolsko leto", (v) => v.schoolYear],
  ["Razred", (v) => v.grade],
  ["Skupina", (v) => v.group],
  ["Ime otroka", (v) => v.data.childFirstName],
  ["Priimek otroka", (v) => v.data.childLastName],
  ["Vpis", (v) => (v.data.status ? STATUS_SHORT[v.data.status] : "")],
  ["E-pošta", (v) => v.data.email],
  ["Spol", (v) => (v.data.sex ? SEX_LABEL[v.data.sex] : "")],
  ["Datum rojstva", (v) => (v.data.birthDate ? formatDate(v.data.birthDate) : "")],
  ["Kraj rojstva", (v) => v.data.birthPlace],
  ["Datum krsta", (v) => (v.data.baptismDate ? formatDate(v.data.baptismDate) : "")],
  ["Župnija krsta", (v) => v.data.baptismParish],
  ["Zavetnik", (v) => v.data.patronSaint],
  ["God", (v) => v.data.nameDay],
  ["Naslov", (v) => v.data.address],
  ["Poštna številka", (v) => v.data.postCode],
  ["Pošta", (v) => v.data.postTown],
  ["Župnija", (v) => v.data.homeParish],
  ["Ime očeta", (v) => v.data.fatherFirstName ?? v.data.fatherName],
  ["Priimek očeta", (v) => v.data.fatherLastName],
  ["Oče e-pošta", (v) => v.data.fatherEmail],
  ["Oče telefon", (v) => v.data.fatherPhone],
  ["Ime matere", (v) => v.data.motherFirstName ?? v.data.motherName],
  ["Priimek matere", (v) => v.data.motherLastName],
  ["Dekliški priimek matere", (v) => v.data.motherMaidenName],
  ["Mati e-pošta", (v) => v.data.motherEmail],
  ["Mati telefon", (v) => v.data.motherPhone],
  ["Dejavnosti", (v) => (v.data.activities ?? []).map((a) => ACTIVITY_LABEL[a] ?? a).join(", ")],
  ["Fotografije za arhiv", (v) => (v.data.photoArchive ? "da" : "ne")],
  ["Objava fotografij", (v) => (v.data.photoPublish ? "da" : "ne")],
  ["Opomba", (v) => v.data.notes],
];

const cell = (x: string | number | null | undefined) => {
  const s = x == null ? "" : String(x);
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Semicolon-separated with a BOM, so Slovenian Excel opens it with č, š, ž intact. */
export function enrolmentsCsv(rows: EnrolmentView[]): string {
  const lines = [CSV_COLUMNS.map(([h]) => cell(h)).join(";"), ...rows.map((v) => CSV_COLUMNS.map(([, f]) => cell(f(v))).join(";"))];
  return "﻿" + lines.join("\r\n") + "\r\n";
}

// ── enrolment.setOpen ───────────────────────────────────────────────────────
export const setEnrolmentOpen = defineAction({
  name: "enrolment.setOpen",
  area: "verouk",
  approvable: false,
  schema: z.object({ open: z.boolean() }),
  label: (p) => (p.open ? "Spletni vpis k verouku odprt" : "Spletni vpis k verouku zaprt"),
  apply: async (p, { track, tx, actor }) => {
    const value = p.open ? "true" : "false";
    const [row] = await tx.select().from(schema.appSettings).where(eq(schema.appSettings.key, OPEN_KEY));
    return row
      ? track.update("app_settings", OPEN_KEY, { value, updatedBy: actor.id })
      : track.insert("app_settings", { key: OPEN_KEY, value, updatedBy: actor.id });
  },
  tags: ["verouk"],
});
