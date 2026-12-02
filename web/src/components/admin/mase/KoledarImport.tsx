"use client";

import { useRef, useState, useTransition } from "react";
import { importKoledar, previewKoledar } from "@/app/admin/(app)/teden/actions";
import { useToast } from "@/components/admin/Toast";
import { Button, Pill } from "@/components/admin/ui";
import { kindPrefix } from "@/lib/mase/format";
import type { Plan } from "@/lib/mase/koledar";
import s from "@/components/admin/requests/requests.module.css";

const fmt = (x: { text: string; kind: string }) => `${kindPrefix(x.kind)} ${x.text}`;
const masses = (n: number) => `${n} ${n === 1 ? "maša" : n === 2 ? "maši" : n < 5 ? "maše" : "maš"}`;

/** Maše in nameni → Uvoz: pick Koledar.xlsx, see what changes, then import it as one change. */
export function KoledarImport({ approval }: { approval: boolean }) {
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState("");
  const [busy, start] = useTransition();

  const pick = (file: File | undefined) => {
    if (!file) return;
    setName(file.name);
    setPlan(null);
    setError("");
    const fd = new FormData();
    fd.set("file", file);
    start(async () => {
      const r = await previewKoledar(fd);
      if (r.ok) setPlan(r.data);
      else setError(r.error);
    });
  };

  const apply = () =>
    plan &&
    start(async () => {
      const r = await importKoledar(plan.changes.map((c) => ({ massId: c.massId, intentions: c.intentions })));
      if (!r.ok) return toast.show({ text: r.error, tone: "error" });
      toast.show(
        r.data.pending
          ? { text: "Uvoz čaka na potrditev župnika." }
          : { text: `Uvoženo: ${masses(plan.changes.length)}. Nameni so že na strani.`, historyId: r.data.historyId },
      );
      setPlan(null);
      setName("");
      if (input.current) input.current.value = "";
    });

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <input ref={input} type="file" accept=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <Button icon="up" onClick={() => input.current?.click()} disabled={busy}>
          {name ? "Izberi drugo datoteko" : "Izberi Koledar.xlsx"}
        </Button>
        {name ? <span className="text-ink-2">{busy && !plan ? `Berem ${name} …` : name}</span> : null}
      </div>

      {error ? (
        <div role="alert" className="calm">
          <h3>{error}</h3>
        </div>
      ) : null}

      {!plan && !error && !busy ? (
        <div className="calm">
          <h3>Nameni iz Excela</h3>
          <p>
            Iz lista »Nameni« se preberejo stolpci Sp. Pirniče (Sv. Križ) in Zg. Pirniče (Marijina cerkev). Vsak namen gre k maši tistega dne po urniku. Več namenov v
            eni celici ločite z »&«. Pred uvozom vidite, kaj se spremeni.
          </p>
        </div>
      ) : null}

      {plan ? (
        <>
          <p>
            {plan.changes.length ? <strong>Spremeni se {masses(plan.changes.length)}.</strong> : <strong>Vsi nameni so že vpisani.</strong>}{" "}
            {plan.same ? `${masses(plan.same)} je že enakih. ` : ""}
            {plan.past ? `Pretekli dnevi (${plan.past}) se ne spreminjajo.` : ""}
          </p>

          {plan.changes.length ? (
            <ul className={s.list}>
              {plan.changes.map((c) => (
                <li key={c.massId} className={s.req}>
                  <div>
                    <h3>
                      {c.day}, {c.time}
                    </h3>
                    <p className={s.meta}>{c.church}</p>
                    <div className={s.facts}>
                      {c.add.map((x) => (
                        <Pill key={`a${x.text}`} tone="moss" icon="plus">
                          {fmt(x)}
                        </Pill>
                      ))}
                      {c.remove.map((x) => (
                        <Pill key={`r${x.id}`} tone="alert" icon="x">
                          {fmt(x)}
                        </Pill>
                      ))}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}

          {plan.skipped.length ? (
            <div className="banner gold" role="status">
              {plan.skipped.map((x) => (
                <p key={`s${x.date}${x.text}`}>
                  {x.warning}. {x.day}: {x.text}
                </p>
              ))}
            </div>
          ) : null}

          {plan.noMass.length || plan.tooLong.length || plan.other.length ? (
            <div className="calm">
              <h3>Ne uvozi se</h3>
              <ul className="mt-2 grid gap-1 text-left">
                {plan.noMass.map((x) => (
                  <li key={`n${x.date}${x.place}`}>
                    {x.day}, {x.place}: {x.text} <span className="text-ink-3">(ta dan v tej cerkvi ni maše po urniku)</span>
                  </li>
                ))}
                {plan.tooLong.map((x) => (
                  <li key={`t${x.date}${x.text}`}>
                    {x.text.slice(0, 60)}… <span className="text-ink-3">(daljše od 200 znakov)</span>
                  </li>
                ))}
                {plan.other.map((x) => (
                  <li key={`o${x.date}${x.text}`}>
                    {x.day}, Drugo: {x.text}
                  </li>
                ))}
              </ul>
              {plan.other.length || plan.noMass.length ? <p className="mt-2">Te maše vpišite ročno pri Namenih.</p> : null}
            </div>
          ) : null}

          {plan.changes.length ? (
            <div>
              <Button variant="primary" onClick={apply} disabled={busy}>
                {busy ? "Uvažam …" : approval ? "Pošlji uvoz v potrditev" : `Uvozi (${masses(plan.changes.length)})`}
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
