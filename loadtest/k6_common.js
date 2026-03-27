import http from "k6/http";

const DEFAULT_RUNTIME = "compose-host";
const HOST_BACKEND_PORT = __ENV.HOST_BACKEND_PORT || "5000";
const PUBLISHED_BACKEND_PORT =
  __ENV.PUBLISHED_BACKEND_PORT || __ENV.BACKEND_PUBLIC_PORT || "5001";
const GATEWAY_HTTP_PORT = __ENV.GATEWAY_HTTP_PORT || "8080";
const BACKEND_SERVICE = __ENV.BACKEND_SERVICE || "backend";

const DEFAULT_BASE_URLS = {
  host: `http://localhost:${HOST_BACKEND_PORT}`,
  "compose-host": `http://localhost:${PUBLISHED_BACKEND_PORT}`,
  gateway: `http://localhost:${GATEWAY_HTTP_PORT}`,
  "podman-host": `http://host.containers.internal:${PUBLISHED_BACKEND_PORT}`,
  "podman-network": `http://${BACKEND_SERVICE}:5000`,
};

export const STATUS_200 = http.expectedStatuses(200);
export const STATUS_201 = http.expectedStatuses(201);
export const STATUS_200_OR_400 = http.expectedStatuses(200, 400);
export const STATUS_201_OR_400 = http.expectedStatuses(201, 400);

export function resolveBaseUrl() {
  const explicitBaseUrl = (__ENV.BASE_URL || "").trim();
  if (explicitBaseUrl) {
    return explicitBaseUrl.replace(/\/$/, "");
  }

  const runtime = (__ENV.RUNTIME || DEFAULT_RUNTIME).trim().toLowerCase();
  const fallbackBaseUrl = DEFAULT_BASE_URLS[runtime] || DEFAULT_BASE_URLS.host;
  return fallbackBaseUrl.replace(/\/$/, "");
}

export function jsonHeaders(token) {
  const headers = { "Content-Type": "application/json" };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export function requestParams({ token, tags, expectedStatuses } = {}) {
  const params = { headers: jsonHeaders(token) };
  if (tags) {
    params.tags = tags;
  }
  if (expectedStatuses) {
    params.responseCallback = expectedStatuses;
  }
  return params;
}

export function safeJson(response) {
  try {
    return response.json();
  } catch {
    return null;
  }
}
