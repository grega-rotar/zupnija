import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/admin/Icon";
import { siteGroupsFor } from "@/components/admin/nav";
import { PageHead } from "@/components/admin/ui";
import { requireActor } from "@/lib/admin/session";
import "@/components/admin/vsebina/vsebina.css";

/**
 * Spletna stran: one overview instead of sixteen sidebar entries. Large cards
 * in four groups, only the types this person may edit (same rules as
 * /vsebina/<type>); nobody with none lands here from the nav, so Domov.
 */
export default async function SiteOverviewPage() {
  const actor = await requireActor();
  const groups = siteGroupsFor(actor);
  if (!groups.length) redirect("/");
  return (
    <div className="page enter">
      <PageHead title="Spletna stran" sub="Izberite, kaj želite urediti na javni strani župnije." />
      {groups.map((g) => (
        <section key={g.title} className="sect" aria-labelledby={`sk-${g.cards[0].type}`}>
          <div className="sect-h">
            <h2 id={`sk-${g.cards[0].type}`}>{g.title}</h2>
          </div>
          <div className="vs-cards">
            {g.cards.map((c) => (
              <Link key={c.type} className="qt" href={`/vsebina/${c.type}`}>
                <Icon name={c.icon} />
                <span>
                  {c.label}
                  <small>{c.desc}</small>
                </span>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
