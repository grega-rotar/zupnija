import { ContentList } from "@/components/admin/vsebina/ContentList";
import { SiteSwitches } from "@/components/admin/vsebina/SiteSwitches";
import { getBirmaThisYear } from "@/lib/sacraments/birma";
import { needsApproval } from "@/lib/admin/sections";
import type { ContentType } from "@/lib/content/fields";
import { FormPage } from "../form-page";
import { listDocs, requireType } from "../queries";

/** One plain sentence under each list's title. */
const LEDE: Partial<Record<ContentType, string>> = {
  page: "Stalne strani, npr. O župniji in Zasebnost, sestavljene iz odsekov.",
  article: "Novice iz župnije. Najnovejše so na vrhu.",
  announcement: "Krajša obvestila za domačo stran in seznam obvestil.",
  gallery: "Fotografije z dogodkov, po datumu.",
  parishDocument: "Obrazci, prijavnice in drugi dokumenti za prenos.",
  specialPeriod: "Advent, post, žegnanje … Prikazano samo v izbranem času.",
  church: "Cerkve župnije, v vrstnem redu, kot so na strani.",
  person: "Duhovniki in sodelavci, kot so na strani Župnija.",
  parishGroup: "Zbori, skupine in dejavnosti.",
};

/** /vsebina/<type>: the list, or a singleton's form straight away. */
export default async function ContentTypePage({ params }: { params: Promise<{ type: string }> }) {
  const { type } = await params;
  const { def, actor } = await requireType(type);
  if (def.singleton) {
    // Nastavitve: "Birma letos" (US-009) is saved on its own, through settings.birma.
    const extra = def.type === "settings" ? <SiteSwitches key="site-switches" birma={await getBirmaThisYear()} /> : undefined;
    return <FormPage def={def} id={def.type} singleton approval={needsApproval(actor)} isOwner={actor.isOwner} extra={extra} />;
  }
  const rows = await listDocs(def);
  return <ContentList type={def.type} rows={rows} lede={LEDE[def.type] ?? ""} />;
}
