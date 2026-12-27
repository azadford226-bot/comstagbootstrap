/**
 * Browser-side preparation of images before upload. Phone photos are often larger
 * than the server limit or in formats it does not accept; re-encoding them here lets
 * those uploads succeed instead of being rejected.
 */
export const SERVER_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
// The server accepts 5 MB, but uploads relayed through the Vercel proxy are capped at
// 4.5 MB per request (multipart overhead included), so stay safely below that.
export const PROFILE_IMAGE_MAX_BYTES = 4 * 1024 * 1024;

interface PrepareOptions {
  maxBytes: number;
  maxDimension: number;
}

export async function prepareImageForUpload(
  file: File,
  { maxBytes, maxDimension }: PrepareOptions
): Promise<File> {
  if (SERVER_IMAGE_TYPES.includes(file.type) && file.size <= maxBytes) {
    return file;
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This image format is not supported. Please choose a JPG, PNG or WebP image.");
  }

  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("Could not process this image. Please try a different file.");
  }
  // JPEG has no alpha channel; paint white so transparent areas don't turn black.
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  for (const quality of [0.9, 0.8, 0.7, 0.6, 0.5]) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality)
    );
    if (blob && blob.size <= maxBytes) {
      const name = file.name.replace(/\.[^.]*$/, "") || "image";
      return new File([blob], `${name}.jpg`, { type: "image/jpeg" });
    }
  }
  throw new Error(`Image is too large. Please choose an image under ${Math.round(maxBytes / 1024 / 1024)} MB.`);
}

/** Extracts the user-facing message from a backend error body. */
export function uploadErrorMessage(body: unknown, fallback: string): string {
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    for (const key of ["errorMessage", "message", "detail"]) {
      if (typeof b[key] === "string" && b[key]) return b[key] as string;
    }
  }
  return fallback;
}
