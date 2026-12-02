"use client";

import { useState, useTransition } from "react";
import { setBirma } from "@/app/admin/(app)/vsebina/actions";
import { useToast } from "@/components/admin/Toast";
import { Switch } from "@/components/admin/ui";

/**
 * Switches in Nastavitve that are saved on their own, at once (not with the
 * form's "Shrani"): "Birma letos" (US-009).
 */
export function SiteSwitches({ birma: initial }: { birma: boolean }) {
  const toast = useToast();
  const [birma, setOn] = useState(initial);
  const [busy, start] = useTransition();
  return (
    <section className="vs-block" aria-label="Letos">
      <h2 className="vs-gh">Letos</h2>
      <div className="vs-grp">
        <Switch
          id="birma-letos"
          label="Birma letos"
          hint="Ko je izključeno, birma ni nikjer na spletni strani: zavihek pri zakramentih, dogodki, iskanje in skupina verouka. Vsebina ostane tukaj."
          checked={birma}
          disabled={busy}
          onChange={(on) =>
            start(async () => {
              const r = await setBirma(on);
              if (!r.ok) return toast.show({ text: r.error === "forbidden" ? "Tega ne morete spremeniti." : r.error, tone: "error" });
              if (r.data.status === "pending") return toast.show("Poslano župniku v potrditev.");
              setOn(on);
              toast.show({ text: "Shranjeno", historyId: r.data.historyId });
            })
          }
        />
      </div>
    </section>
  );
}
