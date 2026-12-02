"use client";

import { useActionState } from "react";
import { CheckField, FormError, FormSuccess } from "@/components/forms/kit";
import { saveListsAction } from "@/lib/newsletter/actions";

/**
 * The settings behind the link in every mail (US-006): keep or turn off the
 * monthly bulletin and the weekly mail. Both off = unsubscribed.
 */
export function ListsForm({ token, monthly, weekly }: { token: string; monthly: boolean; weekly: boolean }) {
  const [state, action, pending] = useActionState(saveListsAction, null);
  return (
    <form action={action} className="mt-9 grid gap-4 text-left" noValidate>
      <input type="hidden" name="token" value={token} />
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-body font-semibold text-ink">Kaj želite prejemati</legend>
        <CheckField id="seznam-mesecna" name="monthly" label="Mesečna oznanila" defaultChecked={monthly} />
        <CheckField id="seznam-tedenska" name="weekly" label="Tedenska obvestila (vsako nedeljo)" defaultChecked={weekly} />
      </fieldset>
      <p className="text-small text-ink-3">Če ne izberete ničesar, vas odjavimo od vseh obvestil.</p>
      <div>
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-11 items-center rounded-full bg-moss px-6 text-[15px] font-semibold text-white transition-colors hover:bg-[#8d6b25] disabled:opacity-70"
        >
          {pending ? "Shranjujem …" : "Shrani"}
        </button>
      </div>
      <FormError state={state} />
      {state?.ok ? <FormSuccess message={state.message} /> : null}
    </form>
  );
}
