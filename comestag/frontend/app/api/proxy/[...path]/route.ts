import { NextRequest, NextResponse } from "next/server";
import { logger } from "@/lib/logger";

// Backend URL: BACKEND_URL (server-only) > NEXT_PUBLIC_API_BASE_URL
// Set BACKEND_URL in Vercel to your Railway backend URL (with https://)
const API_BASE_URL =
  process.env.BACKEND_URL ||
  process.env.NEXT_PUBLIC_API_BASE_URL ||
  "";

/**
 * Relays the visitor's IP so backend rate limits apply per visitor rather than to
 * the proxy's shared address. The backend trusts it only with the shared secret.
 */
function clientIpHeaders(request: NextRequest): Record<string, string> {
  const secret = process.env.PROXY_SHARED_SECRET;
  const ip =
    request.headers.get("x-real-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return secret && ip
    ? { "X-Comestag-Client-IP": ip, "X-Comestag-Proxy-Secret": secret }
    : {};
}

function missingBackendResponse() {
  const vercelEnv = process.env.VERCEL_ENV ?? "";
  return NextResponse.json(
    {
      success: false,
      error: "BACKEND_URL_NOT_CONFIGURED",
      message:
        "Set BACKEND_URL (preferred) or NEXT_PUBLIC_API_BASE_URL in Vercel to your Spring API origin (https://…, no path).",
      hint:
        vercelEnv === "preview"
          ? "This is a Preview deployment: add the same variables for the Preview environment (or link env to Production), then redeploy."
          : "Redeploy after saving env vars. Confirm your Railway (or other) API is running.",
      vercelEnv: vercelEnv || undefined,
    },
    { status: 503 }
  );
}

// API routes are not supported in static export
// This file will be ignored during static export build
// Use Spring Boot API endpoints instead

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  if (!API_BASE_URL?.trim()) {
    return missingBackendResponse();
  }
  const { path } = await params;
  const pathString = path.join("/");
  const searchParams = request.nextUrl.searchParams.toString();
  const url = `${API_BASE_URL}/${pathString}${
    searchParams ? `?${searchParams}` : ""
  }`;

  try {
    logger.api("GET", url);

    const headers: HeadersInit = {};

    // Forward Authorization header if present
    const authHeader = request.headers.get("authorization");
    if (authHeader) {
      headers["Authorization"] = authHeader;
    }
    Object.assign(headers, clientIpHeaders(request));

    const response = await fetch(url, {
      method: "GET",
      headers,
    });

    logger.debug("Proxy GET response received", { status: response.status });

    const contentType = response.headers.get("content-type");

    // For Server-Sent Events (SSE) / live streams, stream the body directly without buffering
    if (contentType && contentType.includes("text/event-stream")) {
      return new NextResponse(response.body, {
        status: response.status,
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache, no-transform",
          "Connection": "keep-alive",
          "X-Accel-Buffering": "no",
        },
      });
    }

    // For media files (images, videos, etc.), return the binary data directly
    if (contentType && (contentType.startsWith("image/") || contentType.startsWith("video/") || contentType.startsWith("audio/"))) {
      const buffer = await response.arrayBuffer();
      return new NextResponse(buffer, {
        status: response.status,
        headers: {
          "Content-Type": contentType,
          "Cache-Control": "public, max-age=31536000, immutable",
        },
      });
    }

    // For JSON: read as text first — empty or invalid JSON would throw on response.json() and surface as misleading 500
    if (contentType && contentType.includes("application/json")) {
      const text = await response.text();
      let data: unknown = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        logger.warn("Proxy GET: upstream claimed JSON but body was not valid JSON", {
          status: response.status,
          preview: text.slice(0, 120),
        });
        data = text ? { message: text, raw: true } : {};
      }
      return NextResponse.json(data, { status: response.status });
    }

    // For other responses
    const text = await response.text();
    const data = text ? { message: text } : {};
    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    logger.error("Proxy GET error", error, { url });
    return NextResponse.json(
      {
        error: "PROXY_UPSTREAM_FAILED",
        message:
          "Could not reach the API from the server. Check BACKEND_URL on Vercel and that the Railway app is up.",
      },
      { status: 502 }
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  if (!API_BASE_URL?.trim()) {
    return missingBackendResponse();
  }
  await params;

  // Reconstruct the full path from the original request to preserve trailing slashes
  let fullPath = request.nextUrl.pathname.replace("/api/proxy/", "");
  const searchParams = request.nextUrl.searchParams.toString();

  // Add trailing slash for retry-verification endpoint
  if (fullPath === "v1/auth/retry-verification") {
    fullPath = "v1/auth/retry-verification/";
  }

  const url = `${API_BASE_URL}/${fullPath}${
    searchParams ? `?${searchParams}` : ""
  }`;

  logger.debug("Proxy POST request", {
    url,
    fullPath,
    hasSearchParams: !!searchParams,
  });

  try {
    const contentType = request.headers.get("content-type");
    const isFormData = contentType?.includes("multipart/form-data");

    logger.api("POST", url, { isFormData });

    const headers: HeadersInit = {
      accept: "*/*",
    };

    // Forward Authorization header if present
    const authHeader = request.headers.get("authorization");
    if (authHeader) {
      headers["Authorization"] = authHeader;
    }
    Object.assign(headers, clientIpHeaders(request));

    const fetchOptions: RequestInit = {
      method: "POST",
      headers,
    };

    if (isFormData) {
      // For file uploads, pass FormData directly without setting Content-Type
      // The browser will set it automatically with the correct boundary
      fetchOptions.body = await request.arrayBuffer();
      if (contentType) {
        headers["Content-Type"] = contentType;
      }
    } else {
      // For JSON requests
      let body = {};
      let hasBody = false;
      try {
        const text = await request.text();
        if (text) {
          body = JSON.parse(text);
          hasBody = true;
        }
      } catch {
        logger.debug("No request body in POST");
      }

      if (hasBody) {
        headers["Content-Type"] = "application/json";
        fetchOptions.body = JSON.stringify(body);
      } else {
        fetchOptions.body = "";
      }
    }

    fetchOptions.headers = headers;

    const response = await fetch(url, fetchOptions);

    logger.debug("Proxy POST response received", { status: response.status });

    let data;
    const responseContentType = response.headers.get("content-type");

    try {
      if (
        responseContentType &&
        responseContentType.includes("application/json")
      ) {
        const text = await response.text();
        data = text ? JSON.parse(text) : {};
      } else {
        const text = await response.text();
        data = text ? { message: text } : {};
      }
    } catch {
      logger.debug("Response body is empty or invalid JSON");
      data = {};
    }

    logger.debug("Proxy POST response data", { hasData: !!data });

    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    logger.error("Proxy POST error", error, { url });
    return NextResponse.json(
      {
        error: "PROXY_UPSTREAM_FAILED",
        message:
          "Could not reach the API from the server. Check BACKEND_URL on Vercel and that the Railway app is up.",
      },
      { status: 502 }
    );
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  if (!API_BASE_URL?.trim()) {
    return missingBackendResponse();
  }
  const { path } = await params;
  const pathString = path.join("/");
  const searchParams = request.nextUrl.searchParams.toString();
  const url = `${API_BASE_URL}/${pathString}${
    searchParams ? `?${searchParams}` : ""
  }`;

  try {
    let body = {};
    let hasBody = false;
    try {
      const text = await request.text();
      if (text) {
        body = JSON.parse(text);
        hasBody = true;
      }
    } catch {
      logger.debug("No request body in PUT");
    }

    logger.api("PUT", url, { hasBody });

    const headers: HeadersInit = {};

    // Only set Content-Type if there's a body
    if (hasBody) {
      headers["Content-Type"] = "application/json";
    }

    // Forward Authorization header if present
    const authHeader = request.headers.get("authorization");
    if (authHeader) {
      headers["Authorization"] = authHeader;
    }
    Object.assign(headers, clientIpHeaders(request));

    const response = await fetch(url, {
      method: "PUT",
      headers,
      body: hasBody ? JSON.stringify(body) : undefined,
    });

    logger.debug("Proxy PUT response received", { status: response.status });

    let data;
    const contentType = response.headers.get("content-type");

    try {
      if (contentType && contentType.includes("application/json")) {
        const text = await response.text();
        data = text ? JSON.parse(text) : {};
      } else {
        const text = await response.text();
        data = text ? { message: text } : {};
      }
    } catch {
      logger.debug("Response body is empty or invalid JSON");
      data = {};
    }

    logger.debug("Proxy PUT response data", { hasData: !!data });

    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    logger.error("Proxy PUT error", error, { url });
    return NextResponse.json(
      {
        error: "PROXY_UPSTREAM_FAILED",
        message:
          "Could not reach the API from the server. Check BACKEND_URL on Vercel and that the Railway app is up.",
      },
      { status: 502 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  if (!API_BASE_URL?.trim()) {
    return missingBackendResponse();
  }
  const { path } = await params;
  const pathString = path.join("/");
  const searchParams = request.nextUrl.searchParams.toString();
  const url = `${API_BASE_URL}/${pathString}${
    searchParams ? `?${searchParams}` : ""
  }`;

  try {
    logger.api("DELETE", url);

    const headers: HeadersInit = {
      "Content-Type": "application/json",
    };

    // Forward Authorization header if present
    const authHeader = request.headers.get("authorization");
    if (authHeader) {
      headers["Authorization"] = authHeader;
    }
    Object.assign(headers, clientIpHeaders(request));

    const response = await fetch(url, {
      method: "DELETE",
      headers,
    });

    logger.debug("Proxy DELETE response received", { status: response.status });

    let data;
    const contentType = response.headers.get("content-type");

    try {
      if (contentType && contentType.includes("application/json")) {
        const text = await response.text();
        data = text ? JSON.parse(text) : {};
      } else {
        const text = await response.text();
        data = text ? { message: text } : {};
      }
    } catch {
      logger.debug("Response body is empty or invalid JSON");
      data = {};
    }

    logger.debug("Proxy DELETE response data", { hasData: !!data });

    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    logger.error("Proxy DELETE error", error, { url });
    return NextResponse.json(
      {
        error: "PROXY_UPSTREAM_FAILED",
        message:
          "Could not reach the API from the server. Check BACKEND_URL on Vercel and that the Railway app is up.",
      },
      { status: 502 }
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ path: string[] }> }
) {
  if (!API_BASE_URL?.trim()) {
    return missingBackendResponse();
  }
  const { path } = await params;
  const pathString = path.join("/");
  const searchParams = request.nextUrl.searchParams.toString();
  const url = `${API_BASE_URL}/${pathString}${
    searchParams ? `?${searchParams}` : ""
  }`;

  try {
    let body = {};
    let hasBody = false;
    try {
      const text = await request.text();
      if (text) {
        body = JSON.parse(text);
        hasBody = true;
      }
    } catch {
      logger.debug("No request body in PATCH");
    }

    logger.api("PATCH", url, { hasBody });

    const headers: HeadersInit = {};

    if (hasBody) {
      headers["Content-Type"] = "application/json";
    }

    const authHeader = request.headers.get("authorization");
    if (authHeader) {
      headers["Authorization"] = authHeader;
    }
    Object.assign(headers, clientIpHeaders(request));

    const response = await fetch(url, {
      method: "PATCH",
      headers,
      body: hasBody ? JSON.stringify(body) : undefined,
    });

    logger.debug("Proxy PATCH response received", { status: response.status });

    let data;
    const contentType = response.headers.get("content-type");

    try {
      if (contentType && contentType.includes("application/json")) {
        const text = await response.text();
        data = text ? JSON.parse(text) : {};
      } else {
        const text = await response.text();
        data = text ? { message: text } : {};
      }
    } catch {
      logger.debug("Response body is empty or invalid JSON");
      data = {};
    }

    return NextResponse.json(data, { status: response.status });
  } catch (error) {
    logger.error("Proxy PATCH error", error, { url });
    return NextResponse.json(
      {
        error: "PROXY_UPSTREAM_FAILED",
        message:
          "Could not reach the API from the server. Check BACKEND_URL on Vercel and that the Railway app is up.",
      },
      { status: 502 }
    );
  }
}
