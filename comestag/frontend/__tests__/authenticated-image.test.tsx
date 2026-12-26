import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { AuthenticatedImage } from "@/components/atoms/authenticated-image";
import { setAccessToken } from "@/lib/secure-storage";

vi.mock("next/image", () => ({
  default: ({ src, alt }: { src: string; alt: string }) =>
    React.createElement("img", { src, alt }),
}));

describe("authenticated media images", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    sessionStorage.clear();
    localStorage.clear();
  });

  it("loads protected media with the bearer token and releases its object URL", async () => {
    vi.stubEnv("NEXT_PUBLIC_USE_PROXY", "true");
    setAccessToken("test-token");
    const revoke = vi.fn();
    const create = vi.fn().mockReturnValue("blob:test-image");
    const OriginalURL = URL;
    vi.stubGlobal("URL", class extends OriginalURL {
      static createObjectURL = create;
      static revokeObjectURL = revoke;
    });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      blob: () => Promise.resolve(new Blob(["image"], { type: "image/png" })),
    });
    vi.stubGlobal("fetch", fetchMock);
    const { unmount } = render(<AuthenticatedImage src="/api/proxy/v1/media/id" alt="Profile" />);

    await waitFor(() => expect(screen.getByAltText("Profile")).toHaveAttribute("src", "blob:test-image"));
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/proxy/v1/media/id",
      expect.objectContaining({ headers: { Authorization: "Bearer test-token" } })
    );
    unmount();
    expect(revoke).toHaveBeenCalledWith("blob:test-image");
  });

  it("does not send credentials to an external image URL", () => {
    vi.stubEnv("NEXT_PUBLIC_USE_PROXY", "true");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<AuthenticatedImage src="https://cdn.example.com/image.png" alt="External" />);

    expect(screen.getByAltText("External")).toHaveAttribute("src", "https://cdn.example.com/image.png");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("authenticates media fetched directly from the configured backend", async () => {
    vi.stubEnv("NEXT_PUBLIC_USE_PROXY", "true");
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://backend.example.com");
    setAccessToken("test-token");
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 404 });
    vi.stubGlobal("fetch", fetchMock);
    render(<AuthenticatedImage src="https://backend.example.com/v1/media/id" alt="Profile" />);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith(
      "https://backend.example.com/v1/media/id",
      expect.objectContaining({ headers: { Authorization: "Bearer test-token" } })
    ));
  });
});
