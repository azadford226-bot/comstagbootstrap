"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import { getAccessToken } from "@/lib/secure-storage";
import { apiUrl } from "@/lib/api/api-client";

interface AuthenticatedImageProps {
  src: string;
  alt: string;
  fill?: boolean;
  className?: string;
  priority?: boolean;
  width?: number;
  height?: number;
  unoptimized?: boolean;
}

/**
 * Fetches protected media with authorization and displays it as an object URL.
 * This allows loading images that require Authorization headers
 */
export function AuthenticatedImage({
  src,
  alt,
  fill,
  className,
  priority,
  width,
  height,
}: AuthenticatedImageProps) {
  const directBase = process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, "");
  const isMediaUrl = src.startsWith(apiUrl("/v1/media/")) ||
    (!!directBase && src.startsWith(`${directBase}/v1/media/`));
  const [result, setResult] = useState<{ src: string; url?: string; error?: boolean } | null>(null);

  useEffect(() => {
    if (!isMediaUrl) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;

    const fetchImage = async () => {
      try {
        const token = getAccessToken();
        const response = await fetch(src, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          signal: controller.signal,
        });

        if (!response.ok) {
          if (!controller.signal.aborted) setResult({ src, error: true });
          return;
        }

        const blob = await response.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob);
        setResult({ src, url: objectUrl });
      } catch (err) {
        if (!controller.signal.aborted) {
          console.error("Failed to load authenticated image:", err);
          setResult({ src, error: true });
        }
      }
    };

    void fetchImage();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [src, isMediaUrl]);

  if (isMediaUrl && result?.src === src && result.error) {
    return (
      <div
        className={`bg-gray-200 flex items-center justify-center ${
          className || ""
        }`}
        style={
          fill
            ? { position: "absolute", inset: 0 }
            : !fill && width && height
            ? { width, height }
            : undefined
        }
      >
        <span className="text-gray-400 text-sm">Failed to load</span>
      </div>
    );
  }

  const dataUrl = isMediaUrl ? (result?.src === src ? result.url : undefined) : src;
  if (!dataUrl) {
    return (
      <div
        className={`bg-gray-100 animate-pulse ${className || ""}`}
        style={
          fill
            ? { position: "absolute", inset: 0 }
            : !fill && width && height
            ? { width, height }
            : undefined
        }
      />
    );
  }

  return (
    <Image
      src={dataUrl}
      alt={alt}
      fill={fill}
      width={width}
      height={height}
      className={className}
      priority={priority}
      unoptimized
    />
  );
}
