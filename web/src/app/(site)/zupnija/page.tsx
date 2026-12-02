import type { Metadata } from "next";
import { getChurches, getGroups, getPage, getPeople, getSettings } from "@/sanity/data";
import { CATEGORY_LABEL } from "@/lib/groups/category";
import { GroupCard } from "@/components/groups/GroupCard";
import { buildMetadata } from "@/lib/seo";
import { routes } from "@/lib/routes";
import { PageSections, PersonCard } from "@/components/sections/PageSections";
import { ChurchCard } from "@/components/churches/ChurchCard";
import { PageHero } from "@/components/layout/PageHero";
import { Container, Section, SectionHeading, TextLink } from "@/components/ui/primitives";

/** Editors can enrich this page by creating a page with the slug »o-zupniji«. */
const ABOUT_SLUG = "o-zupniji";

export async function generateMetadata(): Promise<Metadata> {
  const [settings, page] = await Promise.all([getSettings(), getPage(ABOUT_SLUG, false)]);
  return buildMetadata({
    settings,
    title: page?.title || "O župniji",
    description: page?.intro || settings?.tagline,
    path: routes.parish,
    seo: page?.seo,
  });
}

export default async function ParishPage() {
  const [settings, page, churches, people, groups] = await Promise.all([getSettings(), getPage(ABOUT_SLUG), getChurches(), getPeople(), getGroups()]);
  // US-012: the children's groups and the councils (ŽPS, ŽGS …) have their own sections here.
  const featured = (["otroci", "sveti"] as const).map((c) => ({ category: c, groups: groups.filter((g) => g.category === c) })).filter((x) => x.groups.length);

  const clergy = people.filter((p) => ["pastor", "assistant", "helper", "deacon"].includes(p.role));

  return (
    <>
      <PageHero settings={settings} header="parishHeader" title={page?.title || "O župniji"} />

      <PageSections sections={page?.sections} />

      {churches.length ? (
        <Section>
          <Container>
            <SectionHeading title="Naše cerkve" action={{ label: "Vse o cerkvah", href: routes.churches }} />
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {churches.map((c) => (
                <ChurchCard key={c._id} church={c} />
              ))}
            </div>
          </Container>
        </Section>
      ) : null}

      {clergy.length ? (
        <Section>
          <Container>
            <SectionHeading title="Kdo skrbi za župnijo" action={{ label: "Vsi sodelavci", href: routes.people }} />
            <div className={clergy.length > 1 ? "grid gap-5 md:grid-cols-2" : "mx-auto max-w-xl"}>
              {clergy.map((p) => (
                <PersonCard key={p._id} person={p} card />
              ))}
            </div>
          </Container>
        </Section>
      ) : null}

      {featured.map((x) => (
        <Section key={x.category}>
          <Container>
            <SectionHeading title={CATEGORY_LABEL[x.category]} action={{ label: "Vse skupine", href: routes.groupsOf(x.category) }} />
            <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4" data-category={x.category}>
              {x.groups.map((g) => (
                <GroupCard key={g._id} group={g} />
              ))}
            </ul>
          </Container>
        </Section>
      ))}

      {/* Only the way to the groups (ZUP-26); "Skupine" in the main menu leads to the same page. */}
      <Section>
        <Container className="flex flex-col items-center text-center">
          <SectionHeading title="Župnija živi po ljudeh" className="mb-3 lg:mb-4" />
          <TextLink href={routes.groups}>Vse skupine</TextLink>
        </Container>
      </Section>
    </>
  );
}
