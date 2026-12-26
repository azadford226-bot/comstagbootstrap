"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { isAwaitingApproval, requiresActiveAccount } from "@/lib/auth/pending-guard";
import { UNDER_REVIEW_PATH } from "@/lib/auth/token-claims";

/** Keeps organizations awaiting approval out of app pages, whichever page they open. */
export default function PendingAccountGuard() {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    if (!requiresActiveAccount(pathname)) return;
    let cancelled = false;
    isAwaitingApproval().then((pending) => {
      if (pending && !cancelled) router.replace(UNDER_REVIEW_PATH);
    });
    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  return null;
}
