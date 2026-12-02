import { describe, expect, it } from "vitest";
import { CONTENT_TYPES } from "@/lib/content/fields";
import { crumbFor, currentItem, navFor, profileLinks, siteGroupsFor } from "./nav";

const owner = { isOwner: true, sections: [] };
const labels = (u: Parameters<typeof navFor>[0]) => navFor(u).map((n) => n.label);
const cards = (u: Parameters<typeof navFor>[0]) => siteGroupsFor(u).flatMap((g) => g.cards.map((c) => c.label));

describe("navFor", () => {
  it("gives the owner six sections, Spletna stran last", () => {
    expect(labels(owner)).toEqual(["Domov", "Maše in nameni", "Oznanila", "Dogodki", "Verouk", "Spletna stran"]);
    expect(navFor(owner).at(-1)?.href).toBe("/vsebina");
  });

  it("keeps Ljudje and Zgodovina out of the sidebar", () => {
    const hrefs = navFor(owner).map((n) => n.href);
    expect(hrefs).not.toContain("/ljudje");
    expect(hrefs).not.toContain("/zgodovina");
  });

  it("shows a helper only their sections, Spletna stran only with a content area", () => {
    expect(labels({ isOwner: false, sections: ["oznanila"] })).toEqual(["Domov", "Oznanila"]);
    expect(labels({ isOwner: false, sections: ["mase", "zupnija"] })).toEqual(["Domov", "Maše in nameni", "Spletna stran"]);
    expect(labels({ isOwner: false, sections: ["vsebina"] })).toEqual(["Domov", "Spletna stran"]);
  });
});

describe("siteGroupsFor (the Spletna stran overview)", () => {
  it("gives the owner every content type once, in four groups", () => {
    const groups = siteGroupsFor(owner);
    expect(groups.map((g) => g.title)).toEqual(["Novice in obvestila", "Strani", "Župnija", "Nastavitve"]);
    const types = groups.flatMap((g) => g.cards.map((c) => c.type));
    expect([...types].sort()).toEqual([...CONTENT_TYPES].sort());
    for (const c of groups.flatMap((g) => g.cards)) expect(c.desc.length).toBeGreaterThan(0);
  });

  it("shows a helper only the areas they were given, never Nastavitve", () => {
    expect(siteGroupsFor({ isOwner: false, sections: ["oznanila"] })).toEqual([]);
    expect(cards({ isOwner: false, sections: ["zupnija"] })).toEqual([
      "Zakramenti",
      "Verouk (stran)",
      "Molitev",
      "Urnik maš (opomba)",
      "Cerkve",
      "Skupine",
      "Duhovniki",
      "Nameni darovanja",
    ]);
    expect(cards({ isOwner: false, sections: ["vsebina"] })).not.toContain("Nastavitve");
    expect(siteGroupsFor({ isOwner: false, sections: ["vsebina", "zupnija"] }).map((g) => g.title)).not.toContain("Nastavitve");
  });
});

describe("profileLinks", () => {
  it("gives Ljudje in dostop to the owner only", () => {
    expect(profileLinks({ isOwner: true }).map((n) => n.href)).toEqual(["/povezave", "/sporocila", "/ljudje", "/zgodovina"]);
    expect(profileLinks({ isOwner: false }).map((n) => n.href)).toEqual(["/povezave", "/zgodovina"]);
  });
});

describe("currentItem and crumbFor", () => {
  const items = navFor(owner);

  it("maps a path to its section", () => {
    expect(currentItem(items, "/")?.label).toBe("Domov");
    expect(currentItem(items, "/oznanila/nalozi")?.label).toBe("Oznanila");
    expect(currentItem(items, "/vsebina")?.label).toBe("Spletna stran");
    expect(currentItem(items, "/vsebina/article/abc")?.label).toBe("Spletna stran");
    expect(currentItem(items, "/neznano")?.label).toBe("Domov");
  });

  it("claims no section on the profile pages", () => {
    expect(currentItem(items, "/zgodovina")).toBeNull();
    expect(currentItem(items, "/ljudje/narocniki")).toBeNull();
  });

  it("reads Spletna stran › type on content pages", () => {
    expect(crumbFor(items, "/vsebina")).toEqual(["Urejanje", "Spletna stran"]);
    expect(crumbFor(items, "/vsebina/article")).toEqual(["Spletna stran", "Novice"]);
    expect(crumbFor(items, "/vsebina/settings")).toEqual(["Spletna stran", "Nastavitve"]);
    expect(crumbFor(items, "/vsebina/article/nov")).toEqual(["Spletna stran", "Novice"]);
    expect(crumbFor(items, "/teden")).toEqual(["Urejanje", "Maše in nameni"]);
    expect(crumbFor(items, "/zgodovina")).toEqual(["Urejanje", "Zgodovina"]);
    expect(crumbFor(items, "/ljudje")).toEqual(["Urejanje", "Ljudje in dostop"]);
  });
});
