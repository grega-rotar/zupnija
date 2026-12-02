/**
 * Consent for an AI connector (OAuth, lib/auth.ts): the plugin sends the
 * signed-in person here with the signed authorize request. "Dovoli" lets the
 * connector act as this person through the MCP endpoint, with exactly their
 * access (and approval) in the editor; "Zavrni" sends it away empty-handed.
 */
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { ChurchMark } from "@/components/ui/ChurchMark";
import { db, schema } from "@/db";
import { auth, redirectTarget } from "@/lib/auth";
import { getActor } from "@/lib/admin/session";
import { SECTION_LABEL } from "@/lib/admin/sections";
import { ConsentForm } from "./ConsentForm";

export const metadata: Metadata = { title: "Povezava s pomočnikom — Urejanje", robots: { index: false, follow: false } };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function ConsentPage({ searchParams }: Props) {
  const params = await searchParams;
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) for (const x of [v ?? []].flat()) query.append(k, x);

  const actor = await getActor();
  if (!actor) redirect(`/prijava?${query}`);

  const { secret } = await auth.$context;
  const valid = await verifyOAuthQueryParams(query.toString(), secret);
  const clientId = query.get("client_id") ?? "";
  const [client] = clientId
    ? await db.select({ name: schema.oauthClient.name, uri: schema.oauthClient.uri }).from(schema.oauthClient).where(eq(schema.oauthClient.clientId, clientId))
    : [];
  const target = redirectTarget(query.get("redirect_uri"));
  const sections = actor.isOwner ? "vse razdelke, tudi ljudi in dostop" : actor.sections.map((s) => SECTION_LABEL[s]).join(", ") || "nič";

  return (
    <div className="grid min-h-dvh place-items-center bg-[#f5f4f1] px-4 py-8 text-ink sm:px-6">
      <div className="grid w-full max-w-md gap-5 rounded-lg bg-surface p-7 shadow-soft sm:p-10">
        <div className="flex items-center gap-2.5">
          <ChurchMark className="w-7" />
          <span className="text-[0.9375rem] font-bold leading-tight tracking-[-0.02em]">Župnija Pirniče</span>
        </div>
        {valid && client && target ? (
          <>
            <h1 className="text-[2rem] leading-[1.05] tracking-[-0.045em]">Povezava s pomočnikom</h1>
            <p className="text-small text-ink-2">
              <b className="font-semibold text-ink">{client.name || "Pomočnik umetne inteligence"}</b> želi urejati spletno stran v vašem imenu ({actor.name}).
            </p>
            <p className="rounded-md bg-alert-soft px-4 py-3 text-small text-ink-2">
              Dostop bo prejel: <b className="font-semibold text-ink">{target}</b>. Dovolite samo, če ste povezavo pravkar začeli sami (za Claude je to
              claude.ai). Če je niste ali naslova ne poznate, kliknite »Zavrni«.
            </p>
            <ul className="grid list-disc gap-1.5 pl-5 text-small text-ink-2">
              <li>Videl bo, kar vidite vi v urejanju: {sections}.</li>
              <li>
                Spremembe bo delal kot vi
                {!actor.isOwner && actor.requiresApproval ? "; tudi te bo moral potrditi župnik" : ""}. Vse so zapisane v Zgodovini in jih lahko razveljavite.
              </li>
              <li>Povezavo prekinete tako, da jo v pomočniku odstranite. Ko župnik odvzame dostop, preneha tudi povezava.</li>
            </ul>
            <ConsentForm />
          </>
        ) : (
          <>
            <h1 className="text-[2rem] leading-[1.05] tracking-[-0.045em]">Povezava je potekla</h1>
            <p className="text-small text-ink-2">Ta zahteva za povezavo ni več veljavna. V pomočniku (npr. Claude) poskusite povezati znova.</p>
          </>
        )}
      </div>
    </div>
  );
}
