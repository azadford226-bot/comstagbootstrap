import { refreshAccessToken } from "@/lib/api/auth";
import { getAccessToken } from "@/lib/secure-storage";
import { isPathAllowedWhilePending, isPendingAccount } from "./token-claims";

// App areas that need an approved (ACTIVE) account; public pages are not listed.
const ACTIVE_ONLY_PREFIXES = [
  "/dashboard", "/home", "/messages", "/rfq", "/opportunities", "/events", "/event",
  "/posts", "/notifications", "/settings", "/billing", "/analytics", "/security",
  "/profile", "/organization", "/consumer-profile",
];

export function requiresActiveAccount(pathname: string): boolean {
  if (isPathAllowedWhilePending(pathname)) return false;
  return ACTIVE_ONLY_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * True when the signed-in account is still awaiting approval. Refreshes first so an
 * account approved since its token was issued is not held on the review page.
 */
export async function isAwaitingApproval(): Promise<boolean> {
  if (!isPendingAccount(getAccessToken())) return false;
  const refreshed = await refreshAccessToken();
  const token = getAccessToken();
  return !refreshed.success || !token || isPendingAccount(token);
}
