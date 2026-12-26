import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import BillingPage from "@/app/billing/page";

const mockUseSearchParams = vi.fn();
const mockGetSubscription = vi.fn();
const mockCreateCheckout = vi.fn();
const mockSyncCheckoutSession = vi.fn();
const mockCreateCustomerPortal = vi.fn();

vi.mock("next/navigation", () => ({
  useSearchParams: () => mockUseSearchParams(),
}));

vi.mock("@/hooks/use-auth", () => ({
  useAuth: () => ({
    user: { userType: "ORGANIZATION", name: "Acme Corp", email: "team@acme.com" },
    isLoading: false,
    isAuthenticated: true,
  }),
}));

vi.mock("@/lib/api/billing", () => ({
  getSubscription: () => mockGetSubscription(),
  createCheckout: () => mockCreateCheckout(),
  syncCheckoutSession: (id: string) => mockSyncCheckoutSession(id),
  createCustomerPortal: () => mockCreateCustomerPortal(),
}));

describe("BillingPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseSearchParams.mockReturnValue(new URLSearchParams());
  });

  it("renders 3-month free trial and $49/month plan for new organizations", async () => {
    mockGetSubscription.mockResolvedValue({
      success: true,
      data: {
        status: "NONE",
        configured: true,
        trialDays: 90,
        monthlyPriceUsd: 49,
        eligibleForTrial: true,
        hasStripeCustomer: false,
      },
    });

    render(<BillingPage />);

    await waitFor(() => {
      expect(screen.getByText(/Start 3-Month Free Trial/i)).toBeInTheDocument();
    });
    expect(screen.getAllByText(/\$49/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/90-day free trial/i).length).toBeGreaterThan(0);
  });

  it("syncs checkout immediately when returning with checkout=success and session_id", async () => {
    mockUseSearchParams.mockReturnValue(
      new URLSearchParams("checkout=success&session_id=cs_test_999")
    );
    mockSyncCheckoutSession.mockResolvedValue({
      success: true,
      data: {
        status: "trialing",
        configured: true,
        trialDays: 90,
        monthlyPriceUsd: 49,
        eligibleForTrial: false,
        hasStripeCustomer: true,
        trialEndsAt: "2027-03-21T00:00:00Z",
      },
    });

    render(<BillingPage />);

    await waitFor(() => {
      expect(mockSyncCheckoutSession).toHaveBeenCalledWith("cs_test_999");
      expect(screen.getByText(/3-Month Free Trial Active/i)).toBeInTheDocument();
      expect(screen.getByText(/Manage Subscription & Invoices/i)).toBeInTheDocument();
    });
  });

  it("shows payment past due warning and portal CTA when past_due", async () => {
    mockGetSubscription.mockResolvedValue({
      success: true,
      data: {
        status: "past_due",
        configured: true,
        trialDays: 90,
        monthlyPriceUsd: 49,
        eligibleForTrial: false,
        hasStripeCustomer: true,
      },
    });
    mockCreateCustomerPortal.mockResolvedValue({
      success: false,
      message: "Portal unavailable in test",
    });

    const user = userEvent.setup();
    render(<BillingPage />);

    const updateBtn = await screen.findByRole("button", { name: /Update Payment Method/i });
    expect(screen.getByText(/latest payment could not be processed/i)).toBeInTheDocument();

    await user.click(updateBtn);
    await waitFor(() => {
      expect(mockCreateCustomerPortal).toHaveBeenCalledTimes(1);
    });
  });
});
