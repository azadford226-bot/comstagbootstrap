import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import RestoreEmailPage from "@/app/restore-email/page";

const state = vi.hoisted(() => ({ identifier: "" }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(
    state.identifier ? { identifier: state.identifier } : {}
  ),
}));
vi.mock("@/lib/api/api-client", () => ({
  apiUrl: (path: string) => `/api/proxy/${path}`,
}));

describe("restore email", () => {
  beforeEach(() => {
    state.identifier = "account_restore";
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("requires a link identifier", () => {
    state.identifier = "";
    render(<RestoreEmailPage />);
    expect(screen.getByRole("alert")).toHaveTextContent("missing its identifier");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("only sends the restore request after confirmation", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);
    render(<RestoreEmailPage />);

    expect(fetchMock).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Restore email" }));

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/proxy/v1/auth/restore-email?identifier=account_restore",
      { method: "POST" }
    );
    expect(await screen.findByRole("status")).toHaveTextContent("has been restored");
  });

  it("reports an upstream failure and allows retry", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 400 }));
    render(<RestoreEmailPage />);

    await userEvent.click(screen.getByRole("button", { name: "Restore email" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("HTTP 400");
    expect(screen.getByRole("button", { name: "Restore email" })).toBeEnabled();
  });
});
