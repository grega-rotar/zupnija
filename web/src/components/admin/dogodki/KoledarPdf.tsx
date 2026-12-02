"use client";

import { useState, useTransition } from "react";
import { setCalendarPdf } from "@/app/admin/(app)/dogodki/actions";
import { useToast } from "@/components/admin/Toast";
import { FileField } from "@/components/admin/vsebina/fields/FileField";
import type { FileValue } from "@/components/admin/vsebina/fields/ImageField.media";

/**
 * The printed annual calendar of the pastoral year (US-010): upload a PDF,
 * it is attached at once (calendar.setPdf) and /koledar shows
 * "Prenesi letni koledar (PDF)". Odstrani takes it off.
 */
export function KoledarPdf({ year, label, fileId }: { year: string; label: string; fileId: string | null }) {
  const toast = useToast();
  const [value, setValue] = useState<FileValue | null>(fileId ? { _type: "file", asset: { _type: "reference", _ref: fileId } } : null);
  const [busy, start] = useTransition();
  return (
    <div className="card mb-5" aria-busy={busy}>
      <div className="card-h">
        <b>Letni koledar {label}</b>
      </div>
      <div className="card-b">
        <FileField
          id="koledar-pdf"
          label="Natisnjeni koledar (PDF)"
          accept=".pdf"
          value={value}
          onChange={(v) =>
            start(async () => {
              const r = await setCalendarPdf(year, v?.asset._ref ?? null);
              if (!r.ok) return toast.show({ text: r.error === "forbidden" ? "Tega ne morete spremeniti." : r.error, tone: "error" });
              if (r.data.status === "pending") return toast.show("Poslano župniku v potrditev.");
              setValue(v);
              toast.show({ text: v ? "Shranjeno. Koledar je na strani Letni koledar." : "Odstranjeno.", historyId: r.data.historyId });
            })
          }
        />
      </div>
    </div>
  );
}
