import type { Metadata } from "next";
import { Suspense } from "react";
import { ListsForm } from "@/components/newsletter/ListsForm";
import { NewsletterNotice } from "@/components/newsletter/Notice";
import { Container, Section, headline } from "@/components/ui/primitives";
import { MONTHLY_LABEL, WEEKLY_LABEL } from "@/lib/newsletter/content";
import { listFromParam, subscriberByToken } from "@/lib/newsletter/service";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Obvestila po e-pošti", robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ token?: string | string[]; izklopljeno?: string | string[] }> };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Where the link in every mail leads (/obvestila/odjava, US-006): the
 * subscriber keeps or turns off the monthly bulletin and the weekly mail.
 */
async function Settings({ searchParams }: Props) {
  const q = await searchParams;
  const token = one(q.token) ?? "";
  const sub = await subscriberByToken(token);
  if (!sub) return <NewsletterNotice title="Povezava ni veljavna." lede="Morda je zastarela ali ni cela. Če se želite odjaviti, nam pišite in vas bomo odjavili." />;
  if (sub.status !== "active") return <NewsletterNotice title="Odjavljeni ste." lede="Ničesar vam ne pošiljamo. Če si premislite, se lahko kadar koli znova prijavite z obrazcem na dnu strani." />;
  const off = listFromParam(one(q.izklopljeno));
  return (
    <Section>
      <Container width="prose" className="flex flex-col items-center py-10 text-center lg:py-16">
        <h1 className={cn("text-balance", headline.h2)}>Obvestila po e-pošti</h1>
        <p className="mt-5 text-balance text-lede text-ink-2">
          {off ? `${off === "monthly" ? "Mesečnih oznanil" : "Tedenskih obvestil"} vam ne bomo več pošiljali. ` : ""}
          Za naslov {sub.email} izberite, kaj želite prejemati: {MONTHLY_LABEL} ali {WEEKLY_LABEL}.
        </p>
        <ListsForm token={token} monthly={sub.monthly} weekly={sub.weekly} />
      </Container>
    </Section>
  );
}

export default function ListsPage(props: Props) {
  return (
    <Suspense>
      <Settings {...props} />
    </Suspense>
  );
}
