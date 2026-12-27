import { afterEach, describe, expect, it, vi } from "vitest";
import { refreshAccessToken } from "@/lib/api/auth";
import { getAccessToken, setRefreshToken } from "@/lib/secure-storage";

describe("refreshAccessToken", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
    localStorage.clear();
  });

  it("shares one request between concurrent callers because refresh tokens are single-use", async () => {
    setRefreshToken("refresh-1");
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ accessToken: "access-2", refreshToken: "refresh-2" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const [a, b] = await Promise.all([refreshAccessToken(), refreshAccessToken()]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a.success && b.success).toBe(true);
    expect(getAccessToken()).toBe("access-2");
  });
});
