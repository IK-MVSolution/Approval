/// <reference types="vite/client" />
import { HTTP_ENDPOINT_CONFIG } from "./httpConfig";
import { getAuthToken } from "../utils/authStorage";

const ENV_BACKEND_PORT =
  (typeof import.meta !== "undefined" && import.meta.env?.VITE_BACKEND_PUBLIC_PORT?.trim()) || "5001";

const resolveDefaultBaseUrl = (): string => {
  if (typeof window === "undefined") {
    return `http://localhost:${ENV_BACKEND_PORT}/api`;
  }

  const { protocol, hostname, port } = window.location;
  const devFrontendPorts = new Set(
    [
      typeof import.meta !== "undefined" ? import.meta.env?.VITE_FRONTEND_DEV_PORT?.trim() : "",
      "5173",
      "4173",
      "4473",
      "5174",
    ].filter(Boolean)
  );

  if (port && devFrontendPorts.has(port)) {
    return `${protocol}//${hostname}:${ENV_BACKEND_PORT}/api`;
  }

  const normalizedPort = port && port !== "80" && port !== "443" ? `:${port}` : "";
  return `${protocol}//${hostname}${normalizedPort}/api`;
};

const normalizeBase = (value: string): string => value.replace(/\/+$/, "");

// ✅ baseURL จาก .env หรือ fallback เป็น host ปัจจุบัน (รองรับการเข้าผ่าน IP)
export const API_BASE_URL = (() => {
  const configured =
    typeof import.meta !== "undefined" ? import.meta.env?.VITE_API_BASE_URL?.trim() : undefined;
  const base = configured && configured.length > 0 ? configured : resolveDefaultBaseUrl();
  return normalizeBase(base);
})();

const FALLBACK_BASE_URL = normalizeBase(resolveDefaultBaseUrl());

// Build a resilient list of API bases: env, current host, and common localhost variants.
const EXTRA_FALLBACKS = (() => {
  const protocol = typeof window !== "undefined" ? window.location.protocol : "http:";
  return [
    normalizeBase(`${protocol}//localhost:${ENV_BACKEND_PORT}/api`),
    normalizeBase(`${protocol}//127.0.0.1:${ENV_BACKEND_PORT}/api`),
  ];
})();

const BASE_CANDIDATES = Array.from(
  new Set([API_BASE_URL, FALLBACK_BASE_URL, ...EXTRA_FALLBACKS].filter(Boolean))
);

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

interface RequestOptions extends RequestInit {
  skipAuth?: boolean;
  retryOnNetworkError?: boolean;
  timeoutMs?: number;
  retries?: number;
}

async function request<T>(
  method: HttpMethod,
  url: string,
  body?: unknown,
  options: RequestOptions = {}
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };

  try {
    if (!options.skipAuth && typeof window !== "undefined") {
      const token = getAuthToken();
      if (token) headers["Authorization"] = `Bearer ${token}`;
    }
  } catch {
    // ignore
  }

  let lastError: unknown;
  const endpointConfig = HTTP_ENDPOINT_CONFIG[url] || {};
  const totalRetries = options.retries ?? endpointConfig.retries ?? 0;
  const timeoutMs = options.timeoutMs ?? endpointConfig.timeout ?? 15000;

  for (const base of BASE_CANDIDATES) {
    try {
      let attempt = 0;
      while (attempt <= totalRetries) {
        attempt += 1;
        const controller = typeof AbortController !== "undefined" ? new AbortController() : undefined;
        let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
        if (controller && timeoutMs && timeoutMs > 0) {
          timeoutHandle = setTimeout(() => controller.abort(), timeoutMs);
        }
        try {
          const response = await fetch(`${base}${url}`, {
            ...options,
            method,
            headers,
            body: body !== undefined ? JSON.stringify(body) : undefined,
            credentials: options.credentials ?? "include",
            signal: controller?.signal,
          });
          if (timeoutHandle) clearTimeout(timeoutHandle);

          const isJson =
            response.headers.get("content-type")?.includes("application/json") ?? false;

          const payload = isJson ? await response.json().catch(() => undefined) : undefined;

          if (!response.ok) {
            let message = `Request failed with status ${response.status}`;
            if (payload && typeof payload === "object") {
              const p = payload as Record<string, unknown>;
              const fromErr = typeof p.error === "string" ? p.error.trim() : "";
              const fromMsg = typeof p.message === "string" ? p.message.trim() : "";
              if (fromErr) message = fromErr;
              else if (fromMsg) message = fromMsg;
            }
            const error: any = new Error(message);
            error.status = response.status;
            error.response = { data: payload, status: response.status };
            throw error;
          }

          return payload as T;
        } catch (error) {
          if (timeoutHandle) clearTimeout(timeoutHandle);
          const isTimeout = (error as any)?.name === "AbortError";
          const isNetworkError =
            error instanceof TypeError ||
            (error as any)?.name === "TypeError" ||
            isTimeout ||
            (error as any)?.message === "Failed to fetch";
          lastError = isTimeout ? new Error(`Request timed out after ${timeoutMs}ms`) : error;
          if (!isNetworkError || attempt > totalRetries) {
            throw lastError;
          }
          if (typeof console !== "undefined") {
            console.warn(
              `[http] request to ${base}${url} failed (attempt ${attempt}/${totalRetries + 1}): ${error}`
            );
          }
        }
      }

    } catch (error) {
      lastError = error;
      const isNetworkError =
        error instanceof TypeError ||
        (error as any)?.name === "TypeError" ||
        (error as any)?.name === "AbortError" ||
        (error as any)?.message === "Failed to fetch";
      const canRetry =
        (options.retryOnNetworkError ?? true) &&
        BASE_CANDIDATES[BASE_CANDIDATES.length - 1] !== base;
      if (!(isNetworkError && canRetry)) {
        throw error;
      }
      if (typeof console !== "undefined") {
        console.warn(
          `[http] request to ${base}${url} failed (${error}). Retrying with fallback base...`
        );
      }
    }
  }

  throw lastError;
}

export const http = {
  get: <T>(url: string, options?: RequestOptions) =>
    request<T>("GET", url, undefined, options),
  post: <T>(url: string, data?: unknown, options?: RequestOptions) =>
    request<T>("POST", url, data, options),
  put: <T>(url: string, data?: unknown, options?: RequestOptions) =>
    request<T>("PUT", url, data, options),
  patch: <T>(url: string, data?: unknown, options?: RequestOptions) =>
    request<T>("PATCH", url, data, options),
  delete: <T>(url: string, options?: RequestOptions) =>
    request<T>("DELETE", url, undefined, options),
};

export default http;
