import { logger } from "@/lib/logger";
import { refreshAccessToken } from "./auth";
import { isDevMode, getDevToken } from "@/lib/dev-auth";
import {
  getAccessToken,
  removeAccessToken,
  removeRefreshToken,
} from "../secure-storage";

function shouldUseSameOriginProxy(): boolean {
  if (process.env.NEXT_PUBLIC_USE_PROXY === "true") return true;
  // Vercel: align SSR and browser — some runtimes omit VERCEL=1 during SSR; VERCEL_URL is set for every deployment (incl. custom domains).
  if (process.env.VERCEL === "1") return true;
  if (process.env.VERCEL_ENV === "production" || process.env.VERCEL_ENV === "preview") return true;
  if (process.env.VERCEL_URL) return true;
  if (process.env.NEXT_PUBLIC_VERCEL_URL) return true;
  if (typeof window !== "undefined") {
    const h = window.location?.hostname ?? "";
    if (h.includes("vercel.app")) return true;
  }
  return false;
}

/**
 * API origin for browser and server. Must match between SSR and client to avoid hydration bugs.
 * On Vercel, always use the same-origin `/api/proxy` (set BACKEND_URL server-side for the route).
 */
export function getApiBaseUrl(): string {
  if (shouldUseSameOriginProxy()) return "/api/proxy";
  return process.env.NEXT_PUBLIC_API_BASE_URL || "";
}

/**
 * Path to a backend route on the same origin (e.g. "v1/profile" → "/api/proxy/v1/profile" when proxied).
 * Use for fetch() from the browser so Vercel hits the Next proxy, not a non-existent Next page.
 */
export function apiUrl(path: string): string {
  const trimmed = path.replace(/^\//, "");
  const base = getApiBaseUrl().replace(/\/$/, "");
  if (!base) return `/${trimmed}`;
  return `${base}/${trimmed}`;
}

// Track if we're currently refreshing to avoid multiple refresh attempts
let isRefreshing = false;
let refreshPromise: Promise<boolean> | null = null;

/**
 * Refresh the access token if needed
 */
async function refreshToken(): Promise<boolean> {
  // If already refreshing, wait for that to complete
  if (isRefreshing && refreshPromise) {
    return refreshPromise;
  }

  isRefreshing = true;
  refreshPromise = (async () => {
    try {
      const result = await refreshAccessToken();
      return result.success;
    } finally {
      isRefreshing = false;
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

/**
 * Make an authenticated API request with automatic token refresh on 401
 */
export async function authenticatedFetch(
  endpoint: string,
  options: RequestInit = {},
  retryOnUnauthorized = true
): Promise<Response> {
  // In dev mode, use mock token
  const accessToken = isDevMode() ? getDevToken() : getAccessToken();

  // Build headers - don't set Content-Type for FormData (browser will set it with boundary)
  const isFormData = options.body instanceof FormData;
  const headers: HeadersInit = {
    ...options.headers,
    ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
  };

  // Remove Content-Type for FormData to let browser set it with boundary
  if (isFormData && headers instanceof Headers) {
    headers.delete("Content-Type");
  } else if (isFormData && typeof headers === "object" && headers !== null) {
    delete (headers as Record<string, string>)["Content-Type"];
    delete (headers as Record<string, string>)["content-type"];
  }

  logger.api(options.method || "GET", endpoint, {
    hasToken: !!accessToken,
    devMode: isDevMode(),
    isFormData,
  });

  const directMediaBase = process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, "");
  const base = isFormData && endpoint.startsWith("/v1/media/") && directMediaBase
    ? directMediaBase
    : getApiBaseUrl();
  let response: Response;
  try {
    response = await fetch(`${base}${endpoint}`, {
      ...options,
      headers,
    });
  } catch (fetchError) {
    // Handle connection errors (e.g., backend not running)
    if (fetchError instanceof TypeError && fetchError.message.includes("Failed to fetch")) {
      const isDevelopment = process.env.NODE_ENV !== "production";
      if (isDevelopment && !isDevMode()) {
        logger.warn(
          "Backend connection failed. Consider enabling dev mode by setting NEXT_PUBLIC_DEV_MODE=true in .env.local, or start the backend server."
        );
      }
      // Re-throw to be handled by caller
      throw fetchError;
    }
    throw fetchError;
  }

  // Handle 401 or check if 403 is token-related
  if ((response.status === 401 || response.status === 403) && retryOnUnauthorized) {
    // For 403, check if it's token-related by examining the error message
    let shouldRefresh = response.status === 401;
    
    if (response.status === 403) {
      try {
        // Clone response to read body without consuming it
        const clonedResponse = response.clone();
        const errorData = await clonedResponse.json().catch(() => ({}));
        const errorMessage = (errorData.message || errorData.error || '').toLowerCase();
        
        // Check if error message indicates token/auth issue
        shouldRefresh = errorMessage.includes('token') || 
                       errorMessage.includes('unauthorized') || 
                       errorMessage.includes('authentication') ||
                       errorMessage.includes('expired') ||
                       errorMessage.includes('invalid');
        
        if (shouldRefresh) {
          logger.warn(`403 appears to be token-related: ${errorMessage}`);
        } else {
          logger.warn(`403 appears to be permission-related: ${errorMessage}`);
        }
      } catch {
        // If we can't parse response, assume it's permission-related to avoid loops
        logger.debug("Could not parse 403 response, assuming permission issue");
        shouldRefresh = false;
      }
    }

    if (shouldRefresh) {
      logger.warn(`Received ${response.status}, attempting token refresh`);

      const refreshed = await refreshToken();

      if (refreshed) {
        logger.info("Token refreshed, retrying request");
        // Retry the request with new token (but don't retry again if it fails)
        return authenticatedFetch(endpoint, options, false);
      } else {
        logger.error("Token refresh failed, redirecting to login");
        // Clear tokens and redirect to login
        removeAccessToken();
        removeRefreshToken();

        // Only redirect if we're in the browser
        if (typeof window !== "undefined") {
          window.location.href = "/login";
        }
      }
    }
  }

  return response;
}

/**
 * Helper function for GET requests
 */
/**
 * Some endpoints wrap results as { success: true, data }; callers expect the payload
 * itself, as with every other endpoint.
 */
export function unwrapEnvelope(body: unknown): unknown {
  if (body && typeof body === "object" && !Array.isArray(body)) {
    const keys = Object.keys(body);
    const b = body as Record<string, unknown>;
    if (b.success === true && "data" in b && keys.every((k) => k === "success" || k === "data" || k === "message")) {
      return b.data;
    }
  }
  return body;
}

export async function authenticatedGet<T = unknown>(
  endpoint: string
): Promise<{ success: boolean; data?: T; message?: string; status?: number }> {
  try {
    const response = await authenticatedFetch(endpoint, { method: "GET" });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      return {
        success: false,
        status: response.status,
        message:
          error.message || `Request failed with status ${response.status}`,
      };
    }

    const data = unwrapEnvelope(await response.json()) as T;
    return {
      success: true,
      data,
    };
  } catch (error) {
    logger.error("API GET error", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "Network error",
    };
  }
}

/**
 * Helper function for POST requests
 */
export async function authenticatedPost<T = unknown>(
  endpoint: string,
  body?: unknown
): Promise<{ success: boolean; data?: T; message?: string; status?: number }> {
  try {
    const response = await authenticatedFetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      return {
        success: false,
        status: response.status,
        message:
          error.message || `Request failed with status ${response.status}`,
      };
    }

    const data = unwrapEnvelope(await response.json()) as T;
    return {
      success: true,
      data,
    };
  } catch (error) {
    logger.error("API POST error", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "Network error",
    };
  }
}

/**
 * Helper function for PUT requests
 */
export async function authenticatedPut<T = unknown>(
  endpoint: string,
  body?: unknown
): Promise<{ success: boolean; data?: T; message?: string; status?: number }> {
  try {
    const response = await authenticatedFetch(endpoint, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      return {
        success: false,
        status: response.status,
        message:
          error.message || `Request failed with status ${response.status}`,
      };
    }

    const data = unwrapEnvelope(await response.json()) as T;
    return {
      success: true,
      data,
    };
  } catch (error) {
    logger.error("API PUT error", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "Network error",
    };
  }
}

/**
 * Helper function for DELETE requests
 */
export async function authenticatedDelete<T = unknown>(
  endpoint: string
): Promise<{ success: boolean; data?: T; message?: string; status?: number }> {
  try {
    const response = await authenticatedFetch(endpoint, {
      method: "DELETE",
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      return {
        success: false,
        status: response.status,
        message:
          error.message || `Request failed with status ${response.status}`,
      };
    }

    // DELETE might return empty response
    const text = await response.text();
    const data = text ? JSON.parse(text) : undefined;

    return {
      success: true,
      data,
    };
  } catch (error) {
    logger.error("API DELETE error", error);
    return {
      success: false,
      message: error instanceof Error ? error.message : "Network error",
    };
  }
}
