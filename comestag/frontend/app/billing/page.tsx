"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertCircle, Check, CheckCircle2, CreditCard, Loader2, ShieldCheck } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import {
  createCheckout,
  createCustomerPortal,
  getSubscription,
  syncCheckoutSession,
  type SubscriptionStatus,
} from "@/lib/api/billing";

const activeStatuses = new Set(["trialing", "active"]);
const attentionStatuses = new Set(["past_due", "unpaid", "incomplete"]);

const PLAN_FEATURES = [
  "Full 3-month (90-day) free trial with immediate access",
  "Verified company profile, portfolio, and partner discovery",
  "Unlimited RFQs, vendor proposals, and procurement workflows",
  "Real-time B2B messaging with typing indicators and read receipts",
  "Opportunities marketplace, events hosting, and organization analytics",
  "Self-serve invoices, payment updates, and cancel anytime via Stripe",
];

function formatDate(value?: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? null
    : new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

function formatStatusLabel(status?: string) {
  switch (status) {
    case "trialing":
      return "3-Month Free Trial Active";
    case "active":
      return "Active Subscription";
    case "past_due":
      return "Payment Past Due";
    case "unpaid":
      return "Unpaid";
    case "canceled":
      return "Canceled";
    case "NONE":
    case "CHECKOUT_CREATED":
      return "Not Subscribed";
    default:
      return status ? status.replace(/_/g, " ") : "Unknown";
  }
}

function BillingContent() {
  const { user, isLoading } = useAuth(true);
  const searchParams = useSearchParams();
  const [subscription, setSubscription] = useState<SubscriptionStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [startingCheckout, setStartingCheckout] = useState(false);
  const [openingPortal, setOpeningPortal] = useState(false);
  const [error, setError] = useState("");

  const checkoutResult = searchParams.get("checkout");
  const sessionId = searchParams.get("session_id");

  useEffect(() => {
    let cancelled = false;
    async function loadSubscription() {
      setLoading(true);
      if (checkoutResult === "success" && sessionId) {
        const synced = await syncCheckoutSession(sessionId);
        if (!cancelled && synced.success && synced.data) {
          setSubscription(synced.data);
          setError("");
          setLoading(false);
          return;
        }
      }

      const result = await getSubscription();
      if (cancelled) return;
      if (result.success && result.data) {
        setSubscription(result.data);
        setError("");
      } else {
        setError(result.message || "Could not load your subscription.");
      }
      setLoading(false);
    }
    loadSubscription();
    return () => {
      cancelled = true;
    };
  }, [checkoutResult, sessionId]);

  if (isLoading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (user?.userType !== "ORGANIZATION") {
    return (
      <section className="max-w-xl mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-semibold text-text-dark">Organization billing</h1>
        <p className="mt-3 text-gray-600">Billing is available to organization accounts.</p>
        <Link href="/dashboard" className="inline-flex mt-6 text-primary font-medium hover:underline">
          Return to dashboard
        </Link>
      </section>
    );
  }

  const isActive = subscription ? activeStatuses.has(subscription.status) : false;
  const needsAttention = subscription ? attentionStatuses.has(subscription.status) : false;
  const eligibleForTrial = subscription?.eligibleForTrial !== false;
  const monthlyPrice = subscription?.monthlyPriceUsd ?? 49;
  const trialDays = subscription?.trialDays ?? 90;
  const periodEnd = formatDate(subscription?.currentPeriodEndsAt);
  const trialEnd = formatDate(subscription?.trialEndsAt);

  async function startCheckout() {
    setStartingCheckout(true);
    setError("");
    const result = await createCheckout();
    if (result.success && result.data?.checkoutUrl) {
      window.location.assign(result.data.checkoutUrl);
      return;
    }
    setError(result.message || "Could not start secure checkout.");
    setStartingCheckout(false);
  }

  async function openCustomerPortal() {
    setOpeningPortal(true);
    setError("");
    const result = await createCustomerPortal();
    if (result.success && result.data?.portalUrl) {
      window.location.assign(result.data.portalUrl);
      return;
    }
    setError(result.message || "Could not open subscription management.");
    setOpeningPortal(false);
  }

  return (
    <section className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <div className="flex items-start gap-4 mb-8">
        <div className="p-3 rounded-lg bg-primary/10 text-primary">
          <CreditCard className="w-6 h-6" />
        </div>
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold text-text-dark">Billing & Subscription</h1>
          <p className="mt-1 text-gray-600">
            Start with 3 months free, then ${monthlyPrice} USD/month. Secured by Stripe.
          </p>
        </div>
      </div>

      {checkoutResult === "success" && (
        <div className="mb-6 flex gap-3 p-4 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-900">
          <CheckCircle2 className="w-5 h-5 mt-0.5 flex-none" />
          <p className="text-sm">
            {isActive
              ? "Your subscription is active! Welcome to ComStag."
              : "Checkout completed. Your subscription status will update momentarily as Stripe confirms it."}
          </p>
        </div>
      )}
      {checkoutResult === "cancelled" && (
        <div className="mb-6 flex gap-3 p-4 rounded-lg border border-amber-200 bg-amber-50 text-amber-900">
          <AlertCircle className="w-5 h-5 mt-0.5 flex-none" />
          <p className="text-sm">Checkout was cancelled. No charge was made.</p>
        </div>
      )}
      {needsAttention && (
        <div className="mb-6 flex gap-3 p-4 rounded-lg border border-red-200 bg-red-50 text-red-900">
          <AlertCircle className="w-5 h-5 mt-0.5 flex-none" />
          <p className="text-sm">
            Your latest payment could not be processed. Please update your payment method in the Stripe Customer Portal to avoid interruption.
          </p>
        </div>
      )}
      {error && (
        <div className="mb-6 flex gap-3 p-4 rounded-lg border border-red-200 bg-red-50 text-red-800">
          <AlertCircle className="w-5 h-5 mt-0.5 flex-none" />
          <p className="text-sm">{error}</p>
        </div>
      )}

      <div className="border border-light-gray rounded-xl bg-white shadow-sm overflow-hidden">
        <div className="p-6 sm:p-8 border-b border-light-gray">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-primary uppercase tracking-wide">
                Organization Plan
              </p>
              <p className="mt-1 text-3xl sm:text-4xl font-bold text-text-dark">
                ${monthlyPrice}{" "}
                <span className="text-base font-normal text-gray-500">USD / month</span>
              </p>
              <p className="mt-1 text-sm font-medium text-emerald-700">
                3 months free ({trialDays}-day free trial) for new organizations
              </p>
            </div>
            {loading ? (
              <Loader2 className="w-5 h-5 animate-spin text-primary" />
            ) : (
              <span
                className={`px-3 py-1 rounded-full text-sm font-medium ${
                  isActive
                    ? "bg-emerald-100 text-emerald-800"
                    : needsAttention
                    ? "bg-red-100 text-red-800"
                    : "bg-gray-100 text-gray-700"
                }`}
              >
                {formatStatusLabel(subscription?.status)}
              </span>
            )}
          </div>

          <ul className="mt-6 space-y-2.5 text-sm text-gray-700">
            {PLAN_FEATURES.map((feature) => (
              <li key={feature} className="flex items-start gap-2.5">
                <Check className="w-4 h-4 text-emerald-600 mt-0.5 flex-none" />
                <span>{feature}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="p-6 sm:p-8 bg-gray-50/60">
          {trialEnd && subscription?.status === "trialing" && (
            <p className="text-sm text-gray-700">
              Free trial ends: <span className="font-semibold">{trialEnd}</span> (automatic ${monthlyPrice}/month billing starts afterward unless cancelled)
            </p>
          )}
          {periodEnd && subscription?.status !== "trialing" && (
            <p className="text-sm text-gray-700">
              Current billing period ends: <span className="font-semibold">{periodEnd}</span>
            </p>
          )}
          {subscription?.cancelAtPeriodEnd && (
            <p className="mt-2 text-sm text-amber-700 font-medium">
              Your subscription is scheduled to cancel at the end of the current period.
            </p>
          )}

          {!loading && !subscription?.configured && (
            <p className="text-sm text-gray-600">
              Online billing is not configured yet. Please contact ComStag support at{" "}
              <Link href="/contact" className="text-primary hover:underline">
                our contact page
              </Link>
              .
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-3">
            {!loading && subscription?.configured && !isActive && !needsAttention && (
              <button
                type="button"
                onClick={startCheckout}
                disabled={startingCheckout}
                className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-primary text-white font-medium hover:bg-primary-dark disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
              >
                {startingCheckout && <Loader2 className="w-4 h-4 animate-spin" />}
                {startingCheckout
                  ? "Opening secure checkout..."
                  : eligibleForTrial
                  ? "Start 3-Month Free Trial"
                  : `Subscribe — $${monthlyPrice}/month`}
              </button>
            )}

            {!loading && subscription?.configured && (isActive || needsAttention || subscription?.hasStripeCustomer) && (
              <button
                type="button"
                onClick={openCustomerPortal}
                disabled={openingPortal}
                className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg font-medium disabled:opacity-60 disabled:cursor-not-allowed transition-colors ${
                  needsAttention
                    ? "bg-red-600 text-white hover:bg-red-700"
                    : "border border-primary text-primary bg-white hover:bg-primary/5"
                }`}
              >
                {openingPortal && <Loader2 className="w-4 h-4 animate-spin" />}
                {openingPortal
                  ? "Opening Stripe portal..."
                  : needsAttention
                  ? "Update Payment Method"
                  : "Manage Subscription & Invoices"}
              </button>
            )}
          </div>

          <div className="mt-5 flex items-center gap-2 text-xs text-gray-500">
            <ShieldCheck className="w-4 h-4 text-gray-400" />
            <span>Payments are processed securely by Stripe. ComStag never stores your card details.</span>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function BillingPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-primary" />
        </div>
      }
    >
      <BillingContent />
    </Suspense>
  );
}