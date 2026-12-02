import { SubscribeForm } from "./SubscribeForm";

/** The footer's "Oznanila po e-pošti" on every page: the only signup (ZUP-17 removed the homepage tile). */
export function FooterSubscribe() {
  return (
    <div className="grid gap-x-10 gap-y-4 py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:items-start">
      <div>
        <h2 className="text-[0.875rem] tracking-[-0.01em] text-ink">Oznanila po e-pošti</h2>
        <p className="mt-1 max-w-[36ch]">
          Župnijska oznanila vsak mesec v vaš <span className="whitespace-nowrap">e-poštni</span> predal.
        </p>
      </div>
      <SubscribeForm labelClassName="sr-only" />
    </div>
  );
}
