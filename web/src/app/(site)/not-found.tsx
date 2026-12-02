import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/Icon";
import { ParishLogo } from "@/components/ui/ParishLogo";
import { Container, Section } from "@/components/ui/primitives";
import { routes } from "@/lib/routes";

/** Where most visitors were heading: the pages people look for most. */
const WAYS: { href: string; icon: IconName; title: string; text: string }[] = [
  { href: routes.masses, icon: "clock", title: "Svete maše", text: "Urnik in maše ta teden" },
  { href: routes.announcements, icon: "document", title: "Oznanila", text: "Kaj se dogaja v župniji" },
  { href: routes.events, icon: "calendar", title: "Dogodki", text: "Srečanja, romanja, praznovanja" },
  { href: routes.contact, icon: "phone", title: "Kontakt", text: "Pisarna in uradne ure" },
];

/**
 * 404 for the public site: the parish mark large and faint behind a short,
 * kind message, a search box (GET /iskanje?q=) and the four pages most
 * visitors want. Server-rendered, no client JS.
 */
export default function NotFound() {
  return (
    <Section className="relative overflow-hidden">
      <ParishLogo
        size={520}
        className="pointer-events-none absolute left-1/2 top-6 -translate-x-1/2 text-gold opacity-[0.07] max-sm:top-10 max-sm:w-[340px] max-sm:h-[340px]"
      />
      <Container width="prose" className="relative flex flex-col items-center py-10 text-center lg:py-20">
        <p className="text-small font-semibold uppercase tracking-[0.18em] text-gold-ink">Napaka 404</p>
        <h1 className="mt-3">Te strani ni</h1>
        <p className="lede mt-5 text-balance">
          Povezava je morda zastarela ali napačno zapisana. Nič hudega, skupaj bomo našli pravo pot.
        </p>
        <blockquote className="mt-6 text-lg italic text-ink-2">
          »Iščite in boste našli.« <cite className="not-italic text-small text-ink-3">(Mt 7,7)</cite>
        </blockquote>

        <form action={routes.search} method="get" role="search" className="mt-9 flex w-full max-w-md items-center gap-2 rounded-full bg-surface p-1.5 pl-5 shadow-soft ring-1 ring-stone focus-within:ring-2 focus-within:ring-gold">
          <Icon name="search" className="size-5 shrink-0 text-ink-3" />
          <label htmlFor="nf-q" className="sr-only">
            Iskanje po strani
          </label>
          <input id="nf-q" name="q" type="search" placeholder="Kaj iščete?" className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none placeholder:text-ink-3" />
          <button type="submit" className="rounded-full bg-moss px-5 py-2.5 text-small font-semibold text-white transition-colors hover:bg-moss-deep">
            Išči
          </button>
        </form>
      </Container>

      <Container className="relative pb-6">
        <ul className="mx-auto grid max-w-4xl gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {WAYS.map((w) => (
            <li key={w.href}>
              <Link
                href={w.href}
                className="group flex h-full items-start gap-3 rounded-lg bg-surface p-4 shadow-soft ring-1 ring-stone/60 transition hover:-translate-y-0.5 hover:ring-gold motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-gold-soft text-gold-ink">
                  <Icon name={w.icon} className="size-5" />
                </span>
                <span className="flex flex-col text-left">
                  <span className="font-semibold text-ink group-hover:text-moss-deep">{w.title}</span>
                  <span className="text-small text-ink-3">{w.text}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-10 text-center text-small text-ink-3">
          <Link href={routes.home} className="font-medium text-gold-ink underline underline-offset-4 hover:text-moss-deep">
            Na domačo stran
          </Link>
          {" · "}
          Če mislite, da gre za napako,{" "}
          <Link href={routes.contact} className="font-medium text-gold-ink underline underline-offset-4 hover:text-moss-deep">
            nam sporočite
          </Link>
          .
        </p>
      </Container>
    </Section>
  );
}
