import { KoledarImport } from "@/components/admin/mase/KoledarImport";
import { MaseTabs } from "@/components/admin/requests/Tabs";
import { PageHead } from "@/components/admin/ui";
import { requirePageArea } from "@/lib/admin/next";
import { needsApproval } from "@/lib/admin/sections";
import { countNewIntentionRequests } from "@/lib/mase/requests";

/** Maše in nameni → Uvoz: the parish's Koledar.xlsx fills the intentions from today on. */
export default async function UvozPage() {
  const actor = await requirePageArea("mase");
  const requests = await countNewIntentionRequests();
  return (
    <div className="page enter">
      <PageHead title="Maše in nameni" sub="Naložite Koledar.xlsx. Nameni od danes naprej se vpišejo k mašam po urniku." />
      <MaseTabs current="/teden/uvoz" requests={requests} />
      <KoledarImport approval={needsApproval(actor)} />
    </div>
  );
}
