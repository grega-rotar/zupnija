import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getSettings } from "@/sanity/data";
import { today } from "@/lib/clock";
import { telHref } from "@/lib/links";
import { buildMetadata } from "@/lib/seo";
import { routes } from "@/lib/routes";
import { AsideTile, FormPage } from "@/components/forms/FormPage";
import { IntentionRequestForm } from "@/components/forms/IntentionRequestForm";
import { TextLink } from "@/components/ui/primitives";

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  return buildMetadata({ settings, title: "Prošnja za mašni namen", description: "Prosite za mašni namen v župniji Pirniče.", path: "/masni-nameni/prosnja" });
}

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_SHORT = ["ne", "po", "to", "sr", "če", "pe", "so"];

/** Ask for a Mass intention online (US-007). Honest copy: it is a request, not a booking; no payment online. */
export default async function IntentionRequestPage() {
  const c = schema.churches;
  const m = schema.massScheduleEntries;
  const [settings, list, schedule] = await Promise.all([
    getSettings(),
    // US-014: only churches that take intentions (not sv. Tomaž).
    db.select({ id: c.id, slug: c.slug, name: c.shortName }).from(c).where(eq(c.acceptsIntentions, true)).orderBy(asc(c.position)),
    db.select({ churchId: m.churchId, weekdays: m.weekdays, validUntil: m.validUntil }).from(m),
  ]);
  // "to, sr, če, so, ne": the church's regular mass days, Monday first.
  const t = today();
  const churches = list.map(({ slug, name, id }) => {
    const days = new Set(schedule.filter((e) => e.churchId === id && (!e.validUntil || e.validUntil >= t)).flatMap((e) => e.weekdays));
    return { slug, name, days: DAY_ORDER.filter((d) => days.has(d)).map((d) => DAY_SHORT[d]).join(", ") };
  });

  return (
    <FormPage
      title="Prošnja za mašni namen"
      crumbs={[{ label: "Mašni nameni", href: routes.intentions }, { label: "Prošnja" }]}
      heading={
        <>
          Za koga naj se daruje
        </>
      }
      intro="Prošnja še ni potrjen namen. Župnik vas bo poklical ali vam pisal, da uskladite termin."
      aside={
        <>
          <AsideTile title="Kako poteka" warm>
            <p>Župnik pogleda, kateri dnevi so še prosti, in se z vami dogovori za dan in uro.</p>
            <p>Namen je na strani Mašni nameni, ko je vpisan. Na spletu ne plačujete ničesar.</p>
          </AsideTile>
          <AsideTile title="Raje osebno?">
            <p>
              Namen lahko naročite tudi v župnišču v uradnih urah
              {settings?.phone ? (
                <>
                  {" "}ali po telefonu{" "}
                  <a href={telHref(settings.phone)} className="font-medium text-gold-ink hover:underline">
                    {settings.phone}
                  </a>
                </>
              ) : null}
              .
            </p>
            <p>
              <TextLink href={routes.intentions}>Mašni nameni ta teden</TextLink>
            </p>
          </AsideTile>
        </>
      }
    >
      <IntentionRequestForm churches={churches} minDate={today()} />
    </FormPage>
  );
}
