import type { Metadata } from "next";
import { getGroups, getSettings } from "@/sanity/data";
import { buildMetadata } from "@/lib/seo";
import { routes } from "@/lib/routes";
import { GroupCard } from "@/components/groups/GroupCard";
import { GroupSearch } from "@/components/groups/GroupSearch";
import { groupSearchText, queryParam } from "@/components/groups/groupSearch";
import { Container, EmptyState, PageHeader, Section } from "@/components/ui/primitives";
import Link from "next/link";
import { CATEGORY_LABEL, GROUP_CATEGORIES, isCategory } from "@/lib/groups/category";
import { cn } from "@/lib/utils";

const chip = (on: boolean) =>
  cn(
    "inline-flex min-h-11 items-center rounded-full px-4 text-[0.9375rem] font-semibold transition-colors",
    on ? "bg-moss text-white" : "bg-surface text-ink-2 shadow-soft hover:text-ink",
  );

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings();
  return buildMetadata({
    settings,
    title: "Skupine",
    description: "Pevski zbori, ministranti, Karitas, mladi in druge skupine v župniji Pirniče.",
    path: routes.groups,
  });
}

type Props = { searchParams: Promise<{ q?: string | string[]; kategorija?: string | string[] }> };

/** The parish's groups as a grid of cards, in the editor's order (ZUP-13). "Skupine" in the main menu leads here. */
export default async function GroupsPage({ searchParams }: Props) {
  const [all, { q, kategorija }] = await Promise.all([getGroups(), searchParams]);
  // US-012: ?kategorija=sveti shows only that kind; the chips list the kinds there are.
  const picked = Array.isArray(kategorija) ? kategorija[0] : kategorija;
  const category = isCategory(picked) ? picked : null;
  const groups = category ? all.filter((g) => g.category === category) : all;
  const kinds = GROUP_CATEGORIES.filter((c) => all.some((g) => g.category === c));
  return (
    <>
      <PageHeader title="Skupine" crumbs={[{ label: "Župnija", href: routes.parish }, { label: "Skupine" }]} />
      <Section>
        <Container>
          {kinds.length > 1 ? (
            <nav aria-label="Vrsta skupin" className="mb-8 flex flex-wrap justify-center gap-2">
              <Link href={routes.groups} aria-current={category ? undefined : "page"} className={chip(!category)}>
                Vse
              </Link>
              {kinds.map((c) => (
                <Link key={c} href={routes.groupsOf(c)} aria-current={category === c ? "page" : undefined} className={chip(category === c)}>
                  {CATEGORY_LABEL[c]}
                </Link>
              ))}
            </nav>
          ) : null}
          {groups.length ? (
            <GroupSearch
              action={routes.groups}
              initialQuery={queryParam(q)}
              rows={groups.map((g) => ({ id: g._id, text: groupSearchText(g), node: <GroupCard group={g} /> }))}
            />
          ) : (
            <EmptyState title="Skupine še niso vpisane" />
          )}
        </Container>
      </Section>
    </>
  );
}
