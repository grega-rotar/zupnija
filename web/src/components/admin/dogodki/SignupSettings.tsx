"use client";

import { useState, useTransition } from "react";
import { setEventSignup } from "@/app/admin/(app)/dogodki/actions";
import { useToast } from "@/components/admin/Toast";
import { Button, Switch } from "@/components/admin/ui";
import { formatDate } from "@/lib/dates";
import { signups as count } from "./EventList";

export type SignupRow = { id: number; name: string; email: string; phone: string | null; people: number; message: string | null };

/**
 * Online signups of one event (US-016): open or close them, an optional last
 * day, and who signed up. Saved on its own (event.signup), not with the event.
 */
export function SignupSettings({ eventId, open: initialOpen, deadline: initialDeadline, list, disabled }: { eventId: number; open: boolean; deadline: string | null; list: SignupRow[]; disabled?: boolean }) {
  const toast = useToast();
  const [open, setOpen] = useState(initialOpen);
  const [deadline, setDeadline] = useState(initialDeadline ?? "");
  const [busy, start] = useTransition();
  const dirty = open !== initialOpen || (deadline || null) !== initialDeadline;
  const people = list.reduce((n, r) => n + r.people, 0);
  return (
    <section className="field" aria-labelledby="prijave-h">
      <span id="prijave-h">Spletne prijave</span>
      <Switch id="f-signup" label="Prijave na strani dogodka" hint="Ljudje se prijavijo z obrazcem; prijave pridejo na e-pošto župnije in v Sporočila." checked={open} onChange={setOpen} disabled={disabled || busy} />
      {open ? (
        <label className="field">
          <span>Rok za prijave</span>
          <input id="f-deadline" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} disabled={disabled || busy} />
          <small>Neobvezno. Po tem dnevu se obrazec skrije.</small>
        </label>
      ) : null}
      {dirty ? (
        <Button
          size="sm"
          disabled={disabled || busy}
          onClick={() =>
            start(async () => {
              const r = await setEventSignup(eventId, open, deadline || null);
              if (!r.ok) return toast.show({ text: r.error === "forbidden" ? "Dogodkov ne morete urejati." : r.error, tone: "error" });
              toast.show(r.data.status === "pending" ? { text: "Poslano župniku v potrditev." } : { text: "Shranjeno", historyId: r.data.historyId });
            })
          }
        >
          Shrani prijave
        </Button>
      ) : null}
      {list.length ? (
        <div data-testid="signups">
          <small>
            {count(list.length)}, skupaj {people} {people === 1 ? "oseba" : people === 2 ? "osebi" : people < 5 ? "osebe" : "oseb"}
            {initialDeadline ? ` · rok ${formatDate(initialDeadline)}` : ""}
          </small>
          <ul>
            {list.map((r) => (
              <li key={r.id}>
                <b>{r.name}</b> · <a href={`mailto:${r.email}`}>{r.email}</a>
                {r.phone ? ` · ${r.phone}` : ""} · {r.people}
                {r.message ? <em> — {r.message}</em> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : open ? (
        <small>Še ni prijav.</small>
      ) : null}
    </section>
  );
}
