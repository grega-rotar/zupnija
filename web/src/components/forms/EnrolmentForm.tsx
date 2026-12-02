"use client";

import { useActionState, useId, useState } from "react";
import { buttonClassName } from "@/components/ui/primitives";
import { enrolAction } from "@/lib/forms/submit";
import { RULES, RULES_INTRO, RULES_TITLE } from "@/lib/verouk/rules";
import type { FormResult } from "@/lib/forms/public";
import { CheckField, errorOf, Fieldset, FormError, FormSuccess, Honeypot, RadioField, SelectField, TextField, valueOf, valuesOf } from "./kit";

export type EnrolmentGroup = { id: number; name: string };

const ACTIVITIES: [string, string][] = [
  ["ministranti", "Ministranti"],
  ["pevski_zbor", "Otroški pevski zbor"],
  ["skavti", "Skavti"],
];
const GRADES = ["prvi", "drugi", "tretji", "četrti", "peti", "šesti", "sedmi", "osmi", "deveti"].map((o, i) => ({ value: String(i + 1), label: `${i + 1}. (${o})` }));
const STATUSES = [
  { value: "da", label: "DA, otrok je že vpisan" },
  { value: "ne", label: "NE, tokrat otroka vpisujem prvič" },
  { value: "sprememba", label: "Otrok je že vpisan, vendar želim spremeniti določene podatke." },
];
const YES_NO = [
  { value: "da", label: "DA" },
  { value: "ne", label: "NE" },
];
const SEXES = [
  { value: "decek", label: "Deček" },
  { value: "deklica", label: "Deklica" },
];

/**
 * The Verouk enrolment (US-006). After a successful submit, "Dodaj še enega
 * otroka" opens a fresh form with the parents' fields already filled in.
 */
export function EnrolmentForm({ groups }: { groups: EnrolmentGroup[] }) {
  const [round, setRound] = useState(0);
  const [seed, setSeed] = useState<Record<string, string>>({});
  return (
    <Round
      key={round}
      groups={groups}
      seed={seed}
      onAnother={(values) => {
        setSeed(values);
        setRound((r) => r + 1);
      }}
    />
  );
}

function Round({
  groups,
  seed,
  onAnother,
}: {
  groups: EnrolmentGroup[];
  seed: Record<string, string>;
  onAnother: (values: Record<string, string>) => void;
}) {
  const [state, action, pending] = useActionState<FormResult | null, FormData>(enrolAction, null);
  const id = useId();

  if (state?.ok) {
    return (
      <FormSuccess message={state.message}>
        <button type="button" className={buttonClassName({ variant: "secondary" })} onClick={() => onAnother(state.values ?? {})}>
          Dodaj še enega otroka z enakimi podatki staršev
        </button>
      </FormSuccess>
    );
  }

  const v = (name: string) => valueOf(state, name, seed[name] ?? "");
  const err = (name: string) => errorOf(state, name);
  const f = (name: string) => ({ id: `${id}-${name}`, name, error: err(name), defaultValue: v(name) });
  const acts = valuesOf(state, "activities");
  const closed = state && !state.ok && state.status === 409;

  return (
    <form action={action} noValidate className="space-y-8">
      <FormError state={state} />
      {closed ? null : (
        <>
          <Fieldset legend="Vpis">
            <TextField {...f("email")} label="E-pošta" required type="email" inputMode="email" autoComplete="email" hint="Sem pošljemo potrdilo o vpisu." />
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField {...f("childFirstName")} label="Ime otroka" required autoComplete="off" />
              <TextField {...f("childLastName")} label="Priimek otroka" required autoComplete="off" />
            </div>
            <RadioField {...f("grade")} label="V kateri razred želite vpisati otroka?" required options={GRADES} columns />
            <RadioField {...f("status")} label="Ali ta vaš otrok že obiskuje verouk v župniji Pirniče?" required options={STATUSES} />
          </Fieldset>

          <Fieldset legend="Biografski podatki">
            <RadioField {...f("sex")} label="Otrokov spol" required options={SEXES} />
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField {...f("birthDate")} label="Datum rojstva" required type="date" />
              <TextField {...f("birthPlace")} label="Kraj rojstva" required />
              <TextField {...f("baptismDate")} label="Datum krsta" required type="date" />
              <TextField {...f("baptismParish")} label="Župnija krsta" required />
              <TextField {...f("patronSaint")} label="Otrokov nebeški zavetnik (svetnik)" required />
              <TextField {...f("nameDay")} label="Kdaj ima otrok god?" required placeholder="npr. 24. junij" />
            </div>
            <TextField {...f("address")} label="Naslov bivališča (ulica in številka)" required autoComplete="street-address" />
            <div className="grid gap-5 sm:grid-cols-[10rem_1fr]">
              <TextField {...f("postCode")} label="Poštna številka" required inputMode="numeric" autoComplete="postal-code" />
              <TextField {...f("postTown")} label="Pošta" required autoComplete="address-level2" />
            </div>
            <TextField {...f("homeParish")} label="Iz katere župnije prihaja otrok?" required />
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField {...f("fatherFirstName")} label="Ime očeta" autoComplete="off" />
              <TextField {...f("fatherLastName")} label="Priimek očeta" autoComplete="off" />
              <TextField {...f("motherFirstName")} label="Ime matere" required autoComplete="off" />
              <TextField {...f("motherLastName")} label="Priimek matere" required autoComplete="off" />
              <TextField {...f("motherMaidenName")} label="Dekliški priimek matere" autoComplete="off" />
            </div>
          </Fieldset>

          <Fieldset legend="Kontaktni podatki">
            <div className="grid gap-5 sm:grid-cols-2">
              <TextField {...f("phone1")} label="Telefonska št. (1.)" required type="tel" inputMode="tel" autoComplete="tel" />
              <TextField {...f("phone2")} label="Telefonska št. (2.)" type="tel" inputMode="tel" autoComplete="off" />
              <TextField {...f("email1")} label="E-poštni naslov (1.)" required type="email" inputMode="email" autoComplete="email" />
              <TextField {...f("email2")} label="E-poštni naslov (2.)" type="email" inputMode="email" autoComplete="off" />
            </div>
          </Fieldset>

          <Fieldset legend={groups.length ? "Skupina in dejavnosti" : "Dejavnosti"}>
            {groups.length ? (
              <SelectField
                {...f("groupId")}
                label="Skupina verouka"
                required
                options={groups.map((g) => ({ value: String(g.id), label: g.name }))}
                placeholder="Izberite skupino"
              />
            ) : null}
            <div role="group" aria-labelledby={`${id}-acts`}>
              <p id={`${id}-acts`} className="mb-1.5 text-small font-medium text-ink">
                Otrok bi rad sodeloval tudi pri <span className="font-normal text-ink-3">(neobvezno)</span>
              </p>
              <div className="flex flex-wrap gap-x-6">
                {ACTIVITIES.map(([value, label]) => (
                  <CheckField key={value} id={`${id}-act-${value}`} name="activities" value={value} label={label} defaultChecked={acts.includes(value)} />
                ))}
              </div>
            </div>
          </Fieldset>

          <Fieldset legend="Splošna določila">
            <RadioField
              {...f("photoArchive")}
              label="Soglašate, da se vašega otroka na dejavnostih, povezanih z župnijskim veroukom, lahko fotografira za namen arhiva Župnije Pirniče?"
              required
              options={YES_NO}
            />
            <RadioField
              {...f("photoPublish")}
              label="Soglašate, da se fotografije vašega otroka lahko objavi na spletni strani Župnije Pirniče, v župnijski cerkvi ali v župnijskih tiskanih medijih?"
              required
              options={YES_NO}
            />
            <TextField
              {...f("notes")}
              label="Ali ima otrok kakšne učne ali druge posebnosti, za katere je dobro, da jih poznamo? Prosimo, na kratko jih opišite."
              rows={3}
            />
            <section aria-labelledby={`${id}-rules`} className="rounded-md bg-paper-2 p-5 text-small text-ink-2">
              <h3 id={`${id}-rules`} className="font-bold text-ink">
                {RULES_TITLE}
              </h3>
              <p className="mt-1 font-medium text-ink">{RULES_INTRO}</p>
              <ol className="mt-3 list-decimal space-y-1.5 pl-5">
                {RULES.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ol>
            </section>
            <RadioField {...f("rules")} label="Se strinjate z navedenim pravilnikom?" required options={YES_NO} />
          </Fieldset>
        </>
      )}

      <Honeypot id={id} />
      {closed ? null : (
        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" disabled={pending} className={buttonClassName()}>
            {pending ? "Pošiljam …" : "Oddaj vpis"}
          </button>
          <p className="text-meta text-ink-3">Podatke uporabimo samo za verouk v naši župniji.</p>
        </div>
      )}
    </form>
  );
}
