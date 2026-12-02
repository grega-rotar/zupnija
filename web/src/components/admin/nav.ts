import type { IconName } from "./Icon";
import type { Section } from "@/lib/admin/sections";
import { TYPES, type ContentType } from "@/lib/content/fields";

/** What the shell needs to know about the signed-in person (serialisable). */
export type ShellUser = {
  name: string;
  email: string;
  title: string;
  short: string;
  isOwner: boolean;
  bigText: boolean;
  sections: Section[];
};

type Who = Pick<ShellUser, "isOwner" | "sections">;

export type NavItem = { href: string; label: string; short?: string; icon: IconName };

/** One website content type as a card on the Spletna stran overview. */
export type SiteCard = { type: ContentType; label: string; icon: IconName; desc: string };
export type SiteGroup = { title: string; cards: SiteCard[] };

export const SITE_LABEL = "Spletna stran";

/**
 * "Spletna stran": every website content type in four groups, each with one
 * plain sentence. The sidebar lists them under a collapsible "Spletna stran"
 * heading; the overview page (/vsebina) shows them as cards.
 */
const SITE: Array<{ title: string; cards: Array<[ContentType, string, IconName, string]> }> = [
  {
    title: "Novice in obvestila",
    cards: [
      ["article", "Novice", "news", "Daljši zapisi o tem, kar se dogaja v župniji."],
      ["announcement", "Obvestila", "bell", "Kratka sporočila za domačo stran."],
      ["gallery", "Galerije", "image", "Fotografije z dogodkov."],
      ["parishDocument", "Dokumenti", "file", "Obrazci in prijavnice za prenos."],
    ],
  },
  {
    title: "Strani",
    cards: [
      ["homePage", "Domača stran", "home", "Kar obiskovalec vidi najprej."],
      ["page", "Strani", "page", "Stalne strani, npr. O župniji in Zasebnost."],
      ["sacramentsPage", "Zakramenti", "chalice", "Krst, birma, poroka … in kako se prijaviti."],
      ["catechesisPage", "Verouk (stran)", "book", "Besedilo strani o verouku in vpisu."],
      ["prayerPage", "Molitev", "star", "Stran z molitvami."],
      ["massSchedule", "Urnik maš (opomba)", "cal", "Opomba pod urnikom maš."],
    ],
  },
  {
    title: "Župnija",
    cards: [
      ["church", "Cerkve", "church", "Cerkve župnije, z naslovi in slikami."],
      ["parishGroup", "Skupine", "users", "Zbori, skupine in dejavnosti."],
      ["person", "Duhovniki", "user", "Duhovniki in sodelavci."],
      ["donationPurpose", "Nameni darovanja", "spark", "Za kaj lahko ljudje darujejo."],
      ["specialPeriod", "Posebna obdobja", "spark", "Advent, post, žegnanje … samo v izbranem času."],
    ],
  },
  {
    title: "Nastavitve",
    cards: [["settings", "Nastavitve", "sliders", "Ime, stiki in drugo, kar velja za vso stran."]],
  },
];

const can = (u: Who, s: Section) => u.isOwner || u.sections.includes(s);

/** The overview's groups with only the types this person may edit; empty groups are dropped. */
export function siteGroupsFor(u: Who): SiteGroup[] {
  return SITE.map((g) => ({
    title: g.title,
    cards: g.cards
      .filter(([type]) => {
        const area = TYPES[type].area;
        return area === "owner" ? u.isOwner : can(u, area);
      })
      .map(([type, label, icon, desc]) => ({ type, label, icon, desc })),
  })).filter((g) => g.cards.length > 0);
}

/** The main sections this person may see (sidebar top, phone tab bar). Hrefs are host-relative (admin.<domain>/…). */
export function navFor(u: Who): NavItem[] {
  const items: Array<NavItem | false> = [
    { href: "/", label: "Domov", icon: "home" },
    can(u, "mase") && { href: "/teden", label: "Maše in nameni", short: "Maše", icon: "cal" },
    can(u, "oznanila") && { href: "/oznanila", label: "Oznanila", icon: "file" },
    can(u, "dogodki") && { href: "/dogodki", label: "Dogodki", icon: "star" },
    can(u, "verouk") && { href: "/verouk", label: "Verouk", icon: "book" },
    siteGroupsFor(u).length > 0 && { href: "/vsebina", label: SITE_LABEL, icon: "page" },
  ];
  return items.filter((n): n is NavItem => !!n);
}

/** Every website content type this person may edit, as sidebar links under "Spletna stran". */
export function siteLinksFor(u: Who): NavItem[] {
  return siteGroupsFor(u).flatMap((g) => g.cards.map((c) => ({ href: `/vsebina/${c.type}`, label: c.label, icon: c.icon })));
}

/** Pomočnik AI, Sporočila and Ljudje in dostop (owner only) and Zgodovina: the sidebar's bottom group (and the profile sheet). */
export function profileLinks(u: Pick<ShellUser, "isOwner">): NavItem[] {
  const people: NavItem = { href: "/ljudje", label: "Ljudje in dostop", icon: "users" };
  const history: NavItem = { href: "/zgodovina", label: "Zgodovina", icon: "hist" };
  const ai: NavItem = { href: "/povezave", label: "Pomočnik AI", icon: "spark" };
  // US-015: every form's submissions, for the priest.
  const inbox: NavItem = { href: "/sporocila", label: "Sporočila", icon: "inbox" };
  return u.isOwner ? [ai, inbox, people, history] : [ai, history];
}

/** The editor path without the /admin prefix the proxy rewrites to. */
export function editorPath(pathname: string): string {
  const p = pathname.replace(/^\/admin(?=\/|$)/, "") || "/";
  return p.length > 1 ? p.replace(/\/+$/, "") : p;
}

const under = (path: string, href: string) => path === href || path.startsWith(href + "/");
const profilePage = (path: string) => profileLinks({ isOwner: true }).find((n) => under(path, n.href));

/**
 * The nav item a path belongs to ("/oznanila/nalozi" → Oznanila,
 * "/vsebina/article" → Spletna stran); Domov when none. Null on the profile
 * pages (Ljudje, Zgodovina), so no section claims them.
 */
export function currentItem(items: NavItem[], path: string): NavItem | null {
  if (profilePage(path)) return null;
  return items.find((n) => n.href !== "/" && under(path, n.href)) ?? items[0];
}

/** The top bar's "where am I": [section, page], e.g. ["Spletna stran", "Novice"]. */
export function crumbFor(items: NavItem[], path: string): [string, string] {
  const profile = profilePage(path);
  if (profile) return ["Urejanje", profile.label];
  const type = /^\/vsebina\/([^/]+)/.exec(path)?.[1];
  const card = SITE.flatMap((g) => g.cards).find(([t]) => t === type);
  if (card) return [SITE_LABEL, card[1]];
  return ["Urejanje", currentItem(items, path)?.label ?? "Domov"];
}
