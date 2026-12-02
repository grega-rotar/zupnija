import Link from "next/link";
import { Icon } from "@/components/admin/Icon";
import { PageHead, Pill } from "@/components/admin/ui";
import { formatDate } from "@/lib/dates";
import type { Submission } from "@/lib/forms/inbox";

const hm = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Ljubljana", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Ljubljana", year: "numeric", month: "2-digit", day: "2-digit" });

/** Where a submission's own record is in the editor. */
const recordHref = (ref: string | null) =>
  ref?.startsWith("intention_request:") ? "/teden/prosnje" : ref?.startsWith("enrolment:") ? "/verouk/vpisi" : ref?.startsWith("signup:event:") ? `/dogodki?dogodek=${ref.split(":")[2]}` : null;

/**
 * Sporočila (US-015): everything sent through the site's forms (contact,
 * intention requests, Verouk enrolments, newsletter signups, event and group
 * signups), as mailed to the parish. Owner only.
 */
export function InboxScreen({ items, warning }: { items: Submission[]; warning: string | null }) {
  return (
    <div className="page enter">
      <PageHead title="Sporočila" sub="Vse, kar ljudje pošljejo prek obrazcev na spletni strani. Vsako sporočilo gre tudi na e-pošto župnije." />
      {warning ? (
        <div className="banner alert" role="alert">
          <p>
            <b>{warning}</b>: brez naslova sporočila ne gredo po e-pošti, shranijo pa se tukaj.{" "}
            <Link href="/vsebina/settings">Nastavitve → Kontakt in uradne ure</Link>
          </p>
        </div>
      ) : null}
      {items.length ? (
        <div className="people">
          {items.map((m) => {
            const href = recordHref(m.ref);
            return (
              <article key={m.id} className="card mb-3" data-form={m.form}>
                <div className="card-h">
                  <b>{m.subject}</b>
                  <span className="wsum">
                    {formatDate(ymd.format(m.createdAt))} ob {hm.format(m.createdAt).replace(":", ".")}
                  </span>
                </div>
                <div className="card-b">
                  <p className="wsum">
                    <Pill tone="line">{m.label}</Pill> {m.mailedTo ? `poslano na ${m.mailedTo}` : <Pill tone="alert">ni poslano po e-pošti</Pill>}
                  </p>
                  <p style={{ whiteSpace: "pre-wrap" }}>{m.text}</p>
                  <p className="wsum">
                    {m.replyTo ? (
                      <a href={`mailto:${m.replyTo}`}>
                        <Icon name="mail" /> Odgovori
                      </a>
                    ) : null}
                    {href ? (
                      <>
                        {m.replyTo ? " · " : null}
                        <Link href={href}>Odpri v urejevalniku</Link>
                      </>
                    ) : null}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="calm">
          <h3>Še ni sporočil.</h3>
          <p>Ko kdo pošlje obrazec na spletni strani, bo tukaj.</p>
        </div>
      )}
    </div>
  );
}
