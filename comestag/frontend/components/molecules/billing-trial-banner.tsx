"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertCircle, CreditCard, X } from "lucide-react";
import { getSubscription, type SubscriptionStatus } from "@/lib/api/billing";
import { isDevMode } from "@/lib/dev-auth";

const DISMISS_KEY = "comestag_trial_banner_dismissed";

export default function BillingTrialBanner() {
  const [subscription, setSubscription] = useState<SubscriptionStatus | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        if (sessionStorage.getItem(DISMISS_KEY) === "1") setDismissed(true);
      } catch {
        /* ignore */
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (isDevMode()) return;
    let cancelled = false;
    getSubscription()
      .then((res) => {
        if (!cancelled && res.success && res.data) {
          setSubscription(res.data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  if (!subscription || !subscription.configured) return null;

  const isPastDue = subscription.status === "past_due" || subscription.status === "unpaid";
  const isUnsubscribed =
    subscription.status === "NONE" ||
    subscription.status === "CHECKOUT_CREATED" ||
    subscription.status === "canceled";

  if (!isPastDue && (!isUnsubscribed || dismissed)) return null;

  if (isPastDue) {
    return (
      <div className="mb-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 text-red-900 text-sm">
          <AlertCircle className="w-5 h-5 text-red-600 flex-none" />
          <span>
            <strong>Payment action required:</strong> Your organization&apos;s subscription payment is past due. Update your card in Stripe to keep uninterrupted access.
          </span>
        </div>
        <Link
          href="/billing"
          className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium hover:bg-red-700 transition-colors"
        >
          Update Payment Method
        </Link>
      </div>
    );
  }

  return (
    <div className="mb-6 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3 text-text-dark text-sm">
        <CreditCard className="w-5 h-5 text-primary flex-none" />
        <span>
          <strong>Start your 3-month free trial:</strong> Enjoy {subscription.trialDays ?? 90} days free, then ${subscription.monthlyPriceUsd ?? 49}/month. Cancel anytime via Stripe.
        </span>
      </div>
      <div className="flex items-center gap-2">
        <Link
          href="/billing"
          className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-medium hover:bg-primary-dark transition-colors"
        >
          Activate Free Trial
        </Link>
        <button
          type="button"
          aria-label="Dismiss billing banner"
          onClick={() => {
            setDismissed(true);
            try {
              sessionStorage.setItem(DISMISS_KEY, "1");
            } catch {
              /* ignore */
            }
          }}
          className="p-1.5 text-gray-500 hover:text-gray-800 rounded"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
