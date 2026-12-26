import { authenticatedGet, authenticatedPost } from "./api-client";

export interface SubscriptionStatus {
  status: string;
  trialEndsAt?: string;
  currentPeriodEndsAt?: string;
  cancelAtPeriodEnd?: boolean;
  configured: boolean;
  trialDays?: number;
  monthlyPriceUsd?: number;
  eligibleForTrial?: boolean;
  hasStripeCustomer?: boolean;
}

export function getSubscription() {
  return authenticatedGet<SubscriptionStatus>("/v1/billing/subscription");
}

export function createCheckout() {
  return authenticatedPost<{ checkoutUrl: string; sessionId?: string; trialDays?: number }>("/v1/billing/checkout");
}

export function syncCheckoutSession(sessionId: string) {
  return authenticatedPost<SubscriptionStatus>("/v1/billing/checkout/sync", { sessionId });
}

export function createCustomerPortal() {
  return authenticatedPost<{ portalUrl: string }>("/v1/billing/portal");
}