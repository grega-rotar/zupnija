"use client";

import { useState, useTransition } from "react";
import { disconnectApp } from "@/app/admin/(app)/povezave/actions";
import type { Connection } from "@/lib/mcp/connections";
import { Icon } from "../Icon";
import { useToast } from "../Toast";
import { Button, ChipGroup } from "../ui";
import "./povezave.css";

type App = "claude" | "chatgpt";

/**
 * The steps follow each app's own (English) menu names, quoted, because
 * that is what the priest will see on screen.
 */
const STEPS: Record<App, React.ReactNode[]> = {
  claude: [
    <>Odprite <b>claude.ai</b> (ali aplikacijo Claude) in se prijavite.</>,
    <>Kliknite svoje ime spodaj levo → <b>»Settings«</b> → <b>»Connectors«</b>.</>,
    <>Kliknite <b>»Add custom connector«</b>. Za ime napišite <b>Župnija Pirniče</b>, za URL prilepite naslov zgoraj in kliknite <b>»Add«</b>.</>,
    <>Pri novi povezavi kliknite <b>»Connect«</b>. Odpre se prijava v urejanje: vpišite svoj e-naslov in odprite povezavo iz e-pošte <b>v istem brskalniku</b>.</>,
    <>Preberite, kdo dobi dostop, in kliknite <b>»Dovoli«</b>. Povezava se pokaže spodaj pod »Povezane aplikacije«.</>,
  ],
  chatgpt: [
    <>Odprite <b>chatgpt.com</b> in se prijavite.</>,
    <>Kliknite svoje ime → <b>»Settings«</b> → <b>»Apps & Connectors«</b>. Če gumba za dodajanje ni, pod <b>»Advanced«</b> vklopite <b>»Developer mode«</b>.</>,
    <>Kliknite <b>»Create«</b>. Za ime napišite <b>Župnija Pirniče</b>, za URL prilepite naslov zgoraj, preverjanje pustite na <b>»OAuth«</b> in shranite.</>,
    <>Odpre se prijava v urejanje: vpišite svoj e-naslov in odprite povezavo iz e-pošte <b>v istem brskalniku</b>.</>,
    <>Kliknite <b>»Dovoli«</b>. V novem pogovoru povezavo izberite pod gumbom <b>+</b>.</>,
  ],
};

const EXAMPLES = [
  "Dodaj namen za pokojnega Jožeta Novaka k nedeljski maši ob 10h.",
  "Ta četrtek odpade maša, namene prestavi na naslednjo.",
  "Napiši novico o romanju na Brezje 14. junija in jo objavi.",
  "Kaj je ta teden na sporedu?",
];

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("sl-SI", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Ljubljana" }) : null;

export function ConnectView({ url, apps, needsApproval }: { url: string; apps: Connection[]; needsApproval: boolean }) {
  const [app, setApp] = useState<App>("claude");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const toast = useToast();

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      toast.show({ text: "Kopiranje ni uspelo. Naslov označite in kopirajte ročno.", tone: "error" });
    }
  }

  function remove(c: Connection) {
    if (!window.confirm(`Prekinem povezavo »${c.name}«? Ta aplikacija ne bo več mogla urejati strani.`)) return;
    setBusy(c.clientId);
    startTransition(async () => {
      const r = await disconnectApp(c.clientId);
      setBusy(null);
      toast.show(r.ok ? `Povezava »${c.name}« je prekinjena.` : { text: r.error === "forbidden" ? "Tega ne morete narediti." : r.error, tone: "error" });
    });
  }

  return (
    <>
      <section className="sect">
        <div className="sect-h">
          <h2>1. Naslov povezave</h2>
        </div>
        <div className="ai-url">
          <code>{url}</code>
          <Button variant="primary" icon={copied ? "check" : undefined} onClick={copy}>
            {copied ? "Kopirano" : "Kopiraj"}
          </Button>
        </div>
      </section>

      <section className="sect">
        <div className="sect-h">
          <h2>2. Povežite aplikacijo</h2>
        </div>
        <ChipGroup label="Aplikacija" options={[["claude", "Claude"], ["chatgpt", "ChatGPT"]] as const} value={app} onChange={setApp} />
        <ol className="ai-steps">
          {STEPS[app].map((s, i) => (
            <li key={`${app}-${i}`}>{s}</li>
          ))}
        </ol>
        <p className="ai-note">To naredite samo enkrat na vsaki napravi oz. računu. Če povezave ne začnete sami, je ne odobrite.</p>
      </section>

      <section className="sect">
        <div className="sect-h">
          <h2>3. Napišite, kaj želite</h2>
        </div>
        <ul className="ai-examples">
          {EXAMPLES.map((e) => (
            <li key={e}>
              <Icon name="msg" />»{e}«
            </li>
          ))}
        </ul>
        <p className="ai-note">
          Pomočnik ureja z vašimi pravicami: kar lahko spremenite tukaj, lahko tudi on. Vsaka sprememba je v Zgodovini in jo lahko razveljavite.
          {needsApproval ? " Vaše spremembe še vedno počakajo na odobritev župnika." : ""}
        </p>
      </section>

      <section className="sect">
        <div className="sect-h">
          <h2>Povezane aplikacije</h2>
        </div>
        {apps.length ? (
          <ul className="ai-apps">
            {apps.map((c) => (
              <li key={c.clientId}>
                <Icon name="spark" />
                <span>
                  <b>{c.name}</b>
                  <small>
                    {c.since ? `Povezano ${when(c.since)}` : "Povezano"}
                    {c.lastUsed ? ` · nazadnje ${when(c.lastUsed)}` : ""}
                  </small>
                </span>
                <Button variant="ghost-danger" size="sm" disabled={busy === c.clientId} onClick={() => remove(c)}>
                  Prekini
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="ai-note">Še nobena aplikacija ni povezana.</p>
        )}
      </section>
    </>
  );
}
