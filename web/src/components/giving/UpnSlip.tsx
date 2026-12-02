"use client";

import { useId, useMemo, useState } from "react";
import type { Giving } from "@/lib/giving/donations";
import { buildUpnQr } from "@/lib/giving/upnqr";
import { CopyButton } from "@/components/share/CopyButton";
import { cn } from "@/lib/utils";
import { UpnQr } from "./UpnQr";
import s from "./UpnSlip.module.css";

/** "25", "25,50", "1.000,00" → euros; anything else (or nothing) → null. */
export function parseAmount(raw: string): number | null {
  let v = raw.replace(/\s|€|eur/gi, "");
  if (!v) return null;
  if (v.includes(",")) v = v.replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return null;
  const n = Number(v);
  return n > 0 && n < 1_000_000_000 ? n : null;
}

/**
 * The QR payload for what the donor typed (US-005): the payee's side from the
 * card, the payer's name and the amount when given; never the payer's
 * address (banking apps fill it in). Unchanged payload when nothing is typed.
 */
export function slipPayload(giving: Giving, payerName: string, amountRaw: string): string {
  const amount = parseAmount(amountRaw);
  const name = payerName.trim();
  if (amount === null && !name) return giving.payload;
  const f = giving.slip;
  try {
    return buildUpnQr({
      iban: giving.iban,
      name: f.name,
      address: f.street,
      city: f.city,
      purpose: f.purpose,
      code: f.code,
      reference: f.reference,
      amount,
      payer: name ? { name } : undefined,
    });
  } catch {
    return giving.payload;
  }
}

/**
 * The donation card as a filled-in UPN (ZUP-17): the printed order's fields
 * in its order, the QR where the printed UPN has it (top left, beside the
 * payer's side). The payee's side comes from `giving.slip` (read back from
 * the QR payload); the amount is an input and the QR is rebuilt as it is
 * typed. The payer may type a name (US-005: "Ime plačnika", optional); the
 * address is never asked for: the banking app fills it in from the account.
 * Nothing typed here leaves the browser. On phones the fields stack in one
 * column under a large QR.
 */
export function UpnSlip({ giving, headingLevel = "h3", className }: { giving: Giving; headingLevel?: "h2" | "h3"; className?: string }) {
  const f = giving.slip;
  const H = headingLevel;
  const id = useId();
  const [amountRaw, setAmountRaw] = useState("");
  const [payerName, setPayerName] = useState("");
  const amount = parseAmount(amountRaw);
  const amountInvalid = amountRaw.trim() !== "" && amount === null;

  const payload = useMemo(() => slipPayload(giving, payerName, amountRaw), [giving, payerName, amountRaw]);

  return (
    <div className={cn(s.slip, className)}>
      <div className={s.bar}>
        <H className={s.title}>Dar z nakazilom</H>
        <p className={s.mark} aria-label="Univerzalni plačilni nalog">
          <b aria-hidden="true">UPN</b>
          <span aria-hidden="true">Univerzalni plačilni nalog</span>
        </p>
      </div>
      <div className={s.form}>
        <figure className={s.qr}>
          <UpnQr payload={payload} label={`UPN QR koda: ${f.purpose}, ${f.name}, ${f.iban}${amount !== null ? `, ${amountRaw.trim()} EUR` : ""}`} />
          <figcaption>UPN QR</figcaption>
        </figure>
        <dl className={s.fields}>
          <div className={cn(s.f, s.payer)}>
            <dt>
              <label htmlFor={`${id}-payer`}>Ime plačnika</label>
            </dt>
            <dd className={s.inputs}>
              <input
                id={`${id}-payer`}
                className={s.input}
                value={payerName}
                onChange={(e) => setPayerName(e.target.value)}
                autoComplete="name"
                maxLength={33}
                placeholder="Neobvezno"
              />
            </dd>
          </div>
          <div className={cn(s.f, s.amount)}>
            <dt>
              <label htmlFor={`${id}-amount`}>Znesek</label>
            </dt>
            <dd className={s.inputs}>
              <span className={s.amountRow}>
                <input
                  id={`${id}-amount`}
                  className={cn(s.input, s.mono)}
                  value={amountRaw}
                  onChange={(e) => setAmountRaw(e.target.value)}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="0,00"
                  aria-invalid={amountInvalid || undefined}
                  aria-describedby={amountInvalid ? `${id}-amount-err` : undefined}
                />
                <span className={s.cur} aria-hidden="true">
                  EUR
                </span>
              </span>
              {amountInvalid ? (
                <span id={`${id}-amount-err`} className={s.err}>
                  Npr. 20 ali 20,50
                </span>
              ) : null}
            </dd>
          </div>
          <div className={cn(s.f, s.code)}>
            <dt>Koda namena</dt>
            <dd>{f.code}</dd>
          </div>
          <div className={cn(s.f, s.purpose)}>
            <dt>Namen plačila</dt>
            <dd>{f.purpose}</dd>
          </div>
          <div className={cn(s.f, s.iban)}>
            <dt>IBAN prejemnika</dt>
            <dd>
              <span className={s.mono}>{f.iban}</span>
              <CopyButton text={giving.iban} label="Kopiraj" done="IBAN je kopiran." className={s.copy} />
            </dd>
          </div>
          <div className={cn(s.f, s.ref)}>
            <dt>Referenca prejemnika</dt>
            <dd className={s.mono}>{f.reference}</dd>
          </div>
          <div className={cn(s.f, s.name)}>
            <dt>Ime, ulica in kraj prejemnika</dt>
            <dd>
              {[f.name, f.street, f.city].filter(Boolean).map((line) => (
                <span key={line} className={s.line}>
                  {line}
                </span>
              ))}
            </dd>
          </div>
        </dl>
      </div>
    </div>
  );
}
