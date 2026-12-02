import type { Metadata } from "next";
import Link from "next/link";
import { getSettings } from "@/sanity/data";
import { getKoledar } from "@/lib/koledar/data";
import { SEASON_CALENDAR, SEASON_LABEL } from "@/lib/koledar/pastoral-year";
import { absoluteUrl, buildMetadata } from "@/lib/seo";
import { routes } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { EventRow } from "@/components/events/EventCard";
import { PageHero } from "@/components/layout/PageHero";
import { SubscribeCalendar } from "@/components/share/SubscribeCalendar";
import { Icon } from "@/components/ui/Icon";
import { Button, Container, EmptyState, Section, TextLink, buttonClassName, tile } from "@/components/ui/primitives";

type Props = { searchParams: Promise<{ leto?: string | string[]; sezona?: string | string[] }> };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = await searchParams;
  const [settings, k] = await Promise.all([getSettings(), getKoledar(one(q.leto), one(q.sezona))]);
  return buildMetadata({
    settings,
    title: `Letni koledar ${k.year.label}`,
    description: `Vsi dogodki župnije Pirniče v pastoralnem letu ${k.year.label}, od septembra do avgusta.`,
    path: routes.koledar,
  });
}

/**
 * The pastoral year at a glance (US-010): every public event from September
 * to August by month, the Advent and oratorij calendars as filters, the
 * printed calendar as a PDF when there is one, and the links to the calendar
 * feed and the upcoming events.
 */
export default async function KoledarPage({ searchParams }: Props) {
  const q = await searchParams;
  const [settings, k] = await Promise.all([getSettings(), getKoledar(one(q.leto), one(q.sezona))]);
  const months = k.months.filter((m) => m.events.length);

  return (
    <>
      <PageHero settings={settings} header="eventsHeader" title="Letni koledar" crumbs={[{ label: "Dogodki", href: routes.events }, { label: "Letni koledar" }]}>
        <p className="mt-5 text-lede text-ink-2">Pastoralno leto {k.year.label}, od septembra do avgusta.</p>
        <nav aria-label="Izbira leta" className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link href={routes.koledarOf(k.prev.key)} className={buttonClassName({ variant: "secondary", size: "sm" })}>
            <Icon name="arrow-left" size={16} />
            {k.prev.label}
          </Link>
          <Link href={routes.koledarOf(k.next.key)} className={buttonClassName({ variant: "secondary", size: "sm" })}>
            {k.next.label}
            <Icon name="arrow-right" size={16} />
          </Link>
        </nav>
      </PageHero>

      <Section>
        <Container width="prose" className="grid gap-8">
          <div className="flex flex-wrap items-center justify-center gap-3">
            {k.current
              .filter((s) => s !== k.season)
              .map((s) => (
                <Button key={s} href={routes.koledarOf(k.year.key, s)}>
                  {SEASON_CALENDAR[s]}
                </Button>
              ))}
            {k.season ? (
              <Button href={routes.koledarOf(k.year.key)} variant="secondary">
                Vsi dogodki
              </Button>
            ) : null}
            {k.pdf ? (
              <Button href={k.pdf.url} variant="secondary" external icon="download">
                Prenesi letni koledar (PDF)
              </Button>
            ) : null}
          </div>

          {k.season ? (
            <h2 className="text-center text-h3">
              {SEASON_CALENDAR[k.season]} · {k.count} {k.count === 1 ? "dogodek" : k.count === 2 ? "dogodka" : k.count === 3 || k.count === 4 ? "dogodki" : "dogodkov"}
            </h2>
          ) : null}

          {months.length ? (
            months.map((m) => (
              <section key={m.key} aria-labelledby={`mesec-${m.key}`}>
                <h2 id={`mesec-${m.key}`} className="mb-3 text-h4 text-ink-2">
                  {m.label}
                </h2>
                <ul className={cn(tile, "divide-y divide-stone/70 overflow-hidden")} data-month={m.key}>
                  {m.events.map((e) => (
                    <EventRow key={e._id} event={e} compact badge={e.season ? SEASON_LABEL[e.season] : null} />
                  ))}
                </ul>
              </section>
            ))
          ) : (
            <EmptyState title="Ni dogodkov" text="V tem letu še ni dogodkov." />
          )}

          <div className="grid justify-items-center gap-3 pt-4 text-center">
            <SubscribeCalendar feedUrl={absoluteUrl(routes.calendarFeed, settings)} />
            <TextLink href={routes.events}>Prihajajoči dogodki</TextLink>
          </div>
        </Container>
      </Section>
    </>
  );
}
