import { notFound } from "next/navigation";
import { InboxScreen } from "@/components/admin/inbox/InboxScreen";
import { requireActor } from "@/lib/admin/session";
import { listSubmissions, recipientWarning } from "@/lib/forms/inbox";

/** Sporočila (US-015): every form's submissions. Owner only; anyone else gets 404. */
export default async function InboxPage() {
  const actor = await requireActor();
  if (!actor.isOwner) notFound();
  const [items, warning] = await Promise.all([listSubmissions(), recipientWarning()]);
  return <InboxScreen items={items} warning={warning} />;
}
