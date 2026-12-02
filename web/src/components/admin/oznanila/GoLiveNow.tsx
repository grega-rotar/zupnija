"use client";

import { useTransition } from "react";
import { goLiveNowAction } from "@/app/admin/(app)/oznanila/actions";
import { useToast } from "@/components/admin/Toast";
import { Button } from "@/components/admin/ui";

/** "Objavi takoj" on a month that waits for the last Sunday (US-002). */
export function GoLiveNow({ bulletinId }: { bulletinId: number }) {
  const toast = useToast();
  const [busy, start] = useTransition();
  return (
    <Button
      variant="ghost"
      icon="check"
      disabled={busy}
      aria-busy={busy}
      onClick={() =>
        start(async () => {
          const r = await goLiveNowAction(bulletinId);
          if (!r.ok) return toast.show({ text: r.error === "forbidden" ? "Oznanil ne morete urejati." : r.error, tone: "error" });
          toast.show(r.data.status === "pending" ? { text: "Poslano župniku v potrditev." } : { text: "Objavljeno. Naročniki prejmejo oznanila po e-pošti.", historyId: r.data.historyId });
        })
      }
    >
      Objavi takoj
    </Button>
  );
}
