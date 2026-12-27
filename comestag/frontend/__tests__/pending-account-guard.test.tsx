import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, renderHook, waitFor } from "@testing-library/react";
import { useAuth } from "@/hooks/use-auth";
import PendingAccountGuard from "@/components/pending-account-guard";

const nav = vi.hoisted(() => {
  const router = { replace: vi.fn(), push: vi.fn() };
  return { router, replace: router.replace, pathname: "/dashboard" };
});
const auth = vi.hoisted(() => ({ token: "", refreshedToken: "" }));

vi.mock("next/navigation", () => ({
  useRouter: () => nav.router,
  usePathname: () => nav.pathname,
}));
vi.mock("@/lib/secure-storage", () => ({
  getAccessToken: () => auth.token,
  getUserEmail: () => "ops@acme.example",
  getUserName: () => "Acme",
  getUserType: () => "ORGANIZATION",
  setAccessToken: vi.fn(),
  setRefreshToken: vi.fn(),
  setUserEmail: vi.fn(),
  setUserName: vi.fn(),
  setUserType: vi.fn(),
}));
vi.mock("@/lib/api/auth", () => ({
  refreshAccessToken: vi.fn(async () => {
    auth.token = auth.refreshedToken;
    return { success: true };
  }),
}));
vi.mock("@/lib/auth/logout", () => ({ logout: vi.fn() }));

const tokenWithStatus = (status: string) =>
  `header.${btoa(JSON.stringify({ user: { type: "ORG", status } }))}.signature`;

describe("useAuth pending organization guard", () => {
  beforeEach(() => {
    nav.pathname = "/dashboard";
    nav.replace.mockClear();
  });

  afterEach(() => vi.clearAllMocks());

  it("sends organizations still awaiting approval to the review page", async () => {
    auth.token = tokenWithStatus("PENDING");
    auth.refreshedToken = tokenWithStatus("PENDING");

    const { result } = renderHook(() => useAuth(true));

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/signup/under-review"));
    expect(result.current.user).toBeNull();
  });

  it("lets an organization approved since its token was issued continue", async () => {
    auth.token = tokenWithStatus("PENDING");
    auth.refreshedToken = tokenWithStatus("ACTIVE");

    const { result } = renderHook(() => useAuth(true));

    await waitFor(() => expect(result.current.user).not.toBeNull());
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("allows pending organizations to edit their profile", async () => {
    nav.pathname = "/profile/edit";
    auth.token = tokenWithStatus("PENDING");
    auth.refreshedToken = tokenWithStatus("PENDING");

    const { result } = renderHook(() => useAuth(true));

    await waitFor(() => expect(result.current.user).not.toBeNull());
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("layout guard holds pending organizations on app pages that do not use useAuth", async () => {
    nav.pathname = "/rfq/123";
    auth.token = tokenWithStatus("PENDING");
    auth.refreshedToken = tokenWithStatus("PENDING");

    render(<PendingAccountGuard />);

    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/signup/under-review"));
  });

  it("layout guard leaves public pages alone", async () => {
    nav.pathname = "/about";
    auth.token = tokenWithStatus("PENDING");

    render(<PendingAccountGuard />);

    await new Promise((r) => setTimeout(r, 20));
    expect(nav.replace).not.toHaveBeenCalled();
  });
});
