"use client";

import { useState } from "react";
import { buttonClassName } from "@/components/ui/primitives";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

/**
 * Dovoli / Zavrni. The auth client adds the signed request from this page's
 * URL (oauthProviderClient); the answer is where to send the browser next:
 * back to the AI client with a code, or with access_denied.
 */
export function ConsentForm() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function answer(accept: boolean) {
    setBusy(true);
    setMessage(null);
    const res = await authClient.$fetch<{ redirect: boolean; url: string }>("/oauth2/consent", { method: "POST", body: { accept } });
    if (res.error || !res.data?.url) {
      setBusy(false);
      setMessage("Povezava ni uspela. V pomočniku poskusite znova.");
      return;
    }
    window.location.href = res.data.url;
  }

  return (
    <div className="grid gap-3">
      {message ? (
        <p className="rounded-md bg-alert-soft px-4 py-3 text-small text-alert" role="alert">
          {message}
        </p>
      ) : null}
      <button type="button" className={cn(buttonClassName({ variant: "primary" }), "w-full")} onClick={() => answer(true)} disabled={busy}>
        Dovoli
      </button>
      <button type="button" className={cn(buttonClassName({ variant: "secondary" }), "w-full")} onClick={() => answer(false)} disabled={busy}>
        Zavrni
      </button>
    </div>
  );
}
