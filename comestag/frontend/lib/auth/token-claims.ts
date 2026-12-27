/**
 * Read non-sensitive claims from a Comestag access token for client-side routing.
 * The backend still enforces authorization; these values only choose where to navigate.
 */
interface TokenUserClaims {
  type?: string;
  status?: string;
}

export const UNDER_REVIEW_PATH = "/signup/under-review";

// Organizations awaiting approval may only complete their profile.
const PENDING_ALLOWED_PATHS = [UNDER_REVIEW_PATH, "/profile/edit"];

function decodeUserClaims(token: string | null | undefined): TokenUserClaims | null {
  try {
    const part = token?.split(".")[1];
    if (!part) return null;
    let b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    while (b64.length % 4) b64 += "=";
    return JSON.parse(atob(b64))?.user ?? null;
  } catch {
    return null;
  }
}

export function getTokenUserType(token: string | null | undefined): string | null {
  return decodeUserClaims(token)?.type ?? null;
}

export function isPendingAccount(token: string | null | undefined): boolean {
  return decodeUserClaims(token)?.status === "PENDING";
}

export function isPathAllowedWhilePending(pathname: string): boolean {
  return PENDING_ALLOWED_PATHS.includes(pathname);
}
