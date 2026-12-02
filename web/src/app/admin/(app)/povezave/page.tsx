import { ConnectView } from "@/components/admin/povezave/ConnectView";
import { PageHead } from "@/components/admin/ui";
import { requireActor } from "@/lib/admin/session";
import { mcpResource } from "@/lib/auth";
import { listConnections } from "@/lib/mcp/connections";

/** Pomočnik AI: how to connect Claude or ChatGPT to the editor, and which apps are connected. */
export default async function ConnectPage() {
  const actor = await requireActor();
  const apps = await listConnections(actor.id);
  return (
    <div className="page enter">
      <PageHead
        title="Pomočnik AI"
        sub="Spremembe lahko naročite tudi v Claudu ali ChatGPT-ju, z računalnika ali telefona. Napišete, kaj želite, in pomočnik to uredi tukaj."
      />
      <ConnectView url={mcpResource()} apps={apps} needsApproval={!actor.isOwner && actor.requiresApproval} />
    </div>
  );
}
