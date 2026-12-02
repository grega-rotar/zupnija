"use client";

import { useActionState, useId } from "react";
import Link from "next/link";
import { buttonClassName } from "@/components/ui/primitives";
import { signUpForEvent, signUpForGroup } from "@/lib/forms/signup-actions";
import type { FormResult } from "@/lib/forms/public";
import { routes } from "@/lib/routes";
import { CheckField, errorOf, FormError, FormSuccess, Honeypot, TextField, valueOf } from "./kit";

/**
 * "Prijava" on an event's or a group's page (US-016): name, e-mail, phone
 * (optional), number of people (events), message and consent. The parish
 * gets it by e-mail and in the editor's Sporočila.
 */
export function SignupForm({ target }: { target: { eventId: number } | { groupSlug: string } }) {
  const act = "eventId" in target ? signUpForEvent.bind(null, target.eventId) : signUpForGroup.bind(null, target.groupSlug);
  const [state, action, pending] = useActionState<FormResult | null, FormData>(act, null);
  const id = useId();
  if (state?.ok) return <FormSuccess message={state.message} />;
  const f = (name: string) => ({ id: `${id}-${name}`, name, error: errorOf(state, name), defaultValue: valueOf(state, name) });
  return (
    <form action={action} noValidate className="space-y-5">
      <FormError state={state} />
      <div className="grid gap-5 sm:grid-cols-2">
        <TextField {...f("name")} label="Ime in priimek" required autoComplete="name" />
        <TextField {...f("email")} label="E-pošta" type="email" required autoComplete="email" inputMode="email" />
        <TextField {...f("phone")} label="Telefon" type="tel" autoComplete="tel" hint="Neobvezno." />
        {"eventId" in target ? <TextField {...f("people")} label="Število oseb" type="number" min={1} max={50} required defaultValue={valueOf(state, "people", "1")} /> : null}
      </div>
      <TextField {...f("message")} label="Sporočilo" rows={3} hint="Neobvezno, npr. starost otroka ali kaj, kar moramo vedeti." />
      <CheckField
        id={`${id}-consent`}
        name="consent"
        error={errorOf(state, "consent")}
        label={
          <>
            Strinjam se, da župnija moje podatke uporabi za to prijavo.{" "}
            <Link href={routes.privacy} className="font-semibold text-gold-ink underline-offset-4 hover:underline">
              Zasebnost
            </Link>
          </>
        }
      />
      <Honeypot id={id} />
      <button type="submit" disabled={pending} className={buttonClassName()}>
        {pending ? "Pošiljam …" : "Prijavi se"}
      </button>
    </form>
  );
}
