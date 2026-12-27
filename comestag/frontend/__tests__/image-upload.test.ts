import { afterEach, describe, expect, it, vi } from "vitest";
import { prepareImageForUpload, PROFILE_IMAGE_MAX_BYTES } from "@/lib/image-upload";

const VERCEL_PROXY_BODY_LIMIT = 4.5 * 1024 * 1024;

describe("prepareImageForUpload", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("re-encodes images that the Vercel proxy would reject even though the server accepts them", async () => {
    const original = new File([new Uint8Array(4.6 * 1024 * 1024)], "photo.jpg", { type: "image/jpeg" });
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({ width: 4000, height: 3000, close: vi.fn() }));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillRect: vi.fn(),
      drawImage: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) =>
      callback(new Blob([new Uint8Array(1024 * 1024)], { type: "image/jpeg" }))
    );

    const prepared = await prepareImageForUpload(original, {
      maxBytes: PROFILE_IMAGE_MAX_BYTES,
      maxDimension: 1600,
    });

    expect(prepared).not.toBe(original);
    expect(prepared.size).toBeLessThan(VERCEL_PROXY_BODY_LIMIT);
    expect(prepared.name).toBe("photo.jpg");
  });
});
