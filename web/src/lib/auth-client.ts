/** Better Auth in the browser (login screen, consent screen, sign-out). Same origin as the editor. */
import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { createAuthClient } from "better-auth/react";
import { magicLinkClient } from "better-auth/client/plugins";

export const authClient = createAuthClient({ plugins: [magicLinkClient(), oauthProviderClient()] });

export async function signOut(): Promise<void> {
  await authClient.signOut();
  window.location.href = "/prijava";
}
