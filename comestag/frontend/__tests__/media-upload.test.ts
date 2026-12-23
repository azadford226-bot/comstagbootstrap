import { afterEach, describe, expect, it, vi } from "vitest";
import { authenticatedFetch, authenticatedGet, unwrapEnvelope } from "@/lib/api/api-client";
import { getMediaUrl, uploadPostMedia, uploadProfileMedia } from "@/lib/api/media";
import { setAccessToken } from "@/lib/secure-storage";

describe("media requests", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    sessionStorage.clear();
    localStorage.clear();
  });

  it("sends multipart uploads directly to the configured backend with authentication", async () => {
    vi.stubEnv("NEXT_PUBLIC_USE_PROXY", "true");
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://backend.example.com/");
    setAccessToken("test-token");
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchMock);
    const body = new FormData();
    body.append("file", new File(["image"], "image.png", { type: "image/png" }));

    await authenticatedFetch("/v1/media/profile/image", { method: "POST", body });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://backend.example.com/v1/media/profile/image",
      expect.objectContaining({ method: "POST", body, headers: { Authorization: "Bearer test-token" } })
    );
  });

  it("keeps ordinary API requests on the proxy and reads media from the backend", async () => {
    vi.stubEnv("NEXT_PUBLIC_USE_PROXY", "true");
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://backend.example.com");
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchMock);

    await authenticatedFetch("/v1/profile", { method: "GET" });

    expect(fetchMock.mock.calls[0][0]).toBe("/api/proxy/v1/profile");
    expect(getMediaUrl("image-id")).toBe("https://backend.example.com/v1/media/image-id");
    expect(getMediaUrl("https://cdn.example.com/image.png")).toBe("https://cdn.example.com/image.png");
  });

  it("uses the proxy for uploads when no direct backend is configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_USE_PROXY", "true");
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchMock);

    await authenticatedFetch("/v1/media/post", { method: "POST", body: new FormData() });

    expect(fetchMock.mock.calls[0][0]).toBe("/api/proxy/v1/media/post");
  });

  it("unwraps { success, data } responses so callers get the payload", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true, data: { content: [{ id: "op-1" }], totalElements: 1 } }),
    }));

    const res = await authenticatedGet<{ content: { id: string }[] }>("/v1/opportunities");

    expect(res.data?.content).toEqual([{ id: "op-1" }]);
    expect(unwrapEnvelope({ success: true, data: 1, extra: 2 })).toEqual({ success: true, data: 1, extra: 2 });
  });

  it("rejects more files than the media endpoint supports", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const files = Array.from({ length: 11 }, (_, i) =>
      new File(["image"], `${i}.png`, { type: "image/png" })
    );

    expect(await uploadPostMedia(files)).toMatchObject({
      success: false,
      message: "Maximum 10 files allowed per upload",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows the server's reason when a profile image is rejected", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ status: 1032, errorMessage: "Media type not supported" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await uploadProfileMedia(new File(["image"], "me.png", { type: "image/png" }));

    expect(result).toMatchObject({ success: false, message: "Media type not supported" });
  });

  it("explains unsupported formats instead of sending them to the server", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("decode failed")));

    const result = await uploadProfileMedia(new File(["heic"], "IMG_0001.HEIC", { type: "image/heic" }));

    expect(result).toMatchObject({ success: false, message: expect.stringContaining("JPG, PNG or WebP") });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
