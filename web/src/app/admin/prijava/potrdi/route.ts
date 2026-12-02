/**
 * The link in the sign-in email: /prijava/potrdi?token=…[&next=…]
 * Hands the token to Better Auth's verify endpoint, which sets the session
 * cookie and redirects to Domov (or, when signing in for an AI connector, back
 * to its authorize step; see safeReturnPath), or back to /prijava?error=…
 * (reused or expired link, no access).
 */
import type { NextRequest } from "next/server";
import { verifyMagicLink } from "@/lib/auth";

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  return verifyMagicLink(q.get("token") ?? "", req.headers, q.get("next"));
}
