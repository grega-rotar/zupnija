"use client";

import { useActionState, useId } from "react";
import { buttonClassName } from "@/components/ui/primitives";
import { intentionRequestAction } from "@/lib/forms/submit";
import type { FormResult } from "@/lib/forms/public";
import { errorOf, FormError, FormSuccess, Honeypot, RadioField, SelectField, TextField, valueOf } from "./kit";

const WEEKDAYS = [
  ["1", "ponedeljek"],
  ["2", "torek"],
  ["3", "sreda"],
  ["4", "četrtek"],
  ["5", "petek"],
  ["6", "sobota"],
  ["0", "nedelja"],
].map(([value, label]) => ({ value, label }));

/**
 * The Mass-intention request (US-007), with the questions of the parish's
 * old form. `churches[].days` is e.g. "to, sr, če, so, ne"; `minDate` is today.
 */
export function IntentionRequestForm({ churches, minDate }: { churches: { slug: string; name: string; days?: string }[]; minDate: string }) {
  const [state, action, pending] = useActionState<FormResult | null, FormData>(intentionRequestAction, null);
  const id = useId();
  if (state?.ok) return <FormSuccess message={state.message} />;
  const f = (name: string) => ({ id: `${id}-${name}`, name, error: errorOf(state, name), defaultValue: valueOf(state, name) });

  return (
    <form action={action} noValidate className="space-y-5">
      <FormError state={state} />
      <TextField
        {...f("text")}
        label="Kakšen naj bo mašni namen?"
        required
        maxLength={200}
        placeholder="npr. + Franc Kralj, obl."
        hint="Za pokojno osebo napišite pred imenom »+«, za več pokojnih »++« (npr. ++ iz družine Peterlin). Če ne gre za pokojne, napišite namen (npr. za zdravje). Največ 200 znakov."
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField {...f("date")} label="V bližini katerega datuma želite imeti sveto mašo?" type="date" min={minDate} />
        <SelectField
          {...f("church")}
          label="V kateri cerkvi želite imeti sveto mašo?"
          options={churches.map((c) => ({ value: c.slug, label: c.days ? `${c.name} (${c.days})` : c.name }))}
          placeholder="Vseeno"
        />
        <SelectField {...f("weekday")} label="Kateri dan v tednu bi želeli imeti sveto mašo?" options={WEEKDAYS} placeholder="Vseeno" />
      </div>
      <RadioField
        {...f("elsewhere")}
        label="Je lahko sveta maša opravljena tudi v kakšni drugi cerkvi v Sloveniji?"
        options={[
          { value: "da", label: "Da" },
          { value: "ne", label: "Ne" },
        ]}
        columns
      />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField {...f("name")} label="Vaše ime in priimek" required autoComplete="name" />
        <TextField {...f("contact")} label="Telefon ali e-pošta" required autoComplete="tel" hint="Da uskladimo termin." />
      </div>
      <TextField {...f("note")} label="Opomba" rows={3} />
      <p className="rounded-md bg-paper-2 p-4 text-small text-ink-2">
        Dar za mašo (23 €) lahko ob priliki oddate bodisi v župnišču bodisi v zakristiji pred ali po sveti maši. Hvala za razumevanje.
      </p>
      <Honeypot id={id} />
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className={buttonClassName()}>
          {pending ? "Pošiljam …" : "Pošlji prošnjo"}
        </button>
        <p className="text-meta text-ink-3">Podatke uporabimo samo za dogovor o namenu.</p>
      </div>
    </form>
  );
}
