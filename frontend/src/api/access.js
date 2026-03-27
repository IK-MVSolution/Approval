import http from "./http";
import { API_BASE_URL } from "./http";
import { getAuthToken } from "../utils/authStorage";

export async function fetchMyFlowAccess() {
  const response = await http.get("/access/my", { retryOnNetworkError: false });
  return response?.flows || [];
}

/** Check if current user has access to a flow (canView / canRequest / canApprove). Used by route guard. */
export async function checkFlowAccess(flowKey) {
  const response = await http.get(`/access/check/${encodeURIComponent(flowKey)}`, { retryOnNetworkError: false });
  return response;
}

export async function fetchFlowCatalog() {
  const response = await http.get("/access/catalog", { retryOnNetworkError: false });
  return response?.flows || [];
}

export async function fetchAccessUsers() {
  const response = await http.get("/access/users", { retryOnNetworkError: false });
  return response?.users || [];
}

export async function fetchAccessRules(flowKey = "") {
  const query = flowKey ? `?flowKey=${encodeURIComponent(flowKey)}` : "";
  const response = await http.get(`/access/rules${query}`, { retryOnNetworkError: false });
  return response?.rules || [];
}

export async function importFlowMatrix(flowKey, file, { dryRun = true, replace = true } = {}) {
  const params = new URLSearchParams({
    dryRun: dryRun ? "1" : "0",
    replace: replace ? "1" : "0",
  });
  const token = getAuthToken();
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(
    `${API_BASE_URL}/access/import/${encodeURIComponent(flowKey)}?${params.toString()}`,
    {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: formData,
      credentials: "include",
    }
  );

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const details = Array.isArray(payload?.details) && payload.details.length > 0
      ? `: ${payload.details.slice(0, 3).join(" | ")}`
      : "";
    throw new Error(`${payload?.error || "Import failed"}${details}`);
  }
  return payload;
}

export async function createManualAccessUser(payload) {
  const response = await http.post("/access/users/manual", payload, {
    retryOnNetworkError: false,
  });
  return response;
}

export async function upsertFlowAccessRule(payload) {
  const response = await http.post("/access/rules", payload, {
    retryOnNetworkError: false,
  });
  return response?.rule;
}

export async function deleteFlowAccessRule(ruleId) {
  await http.delete(`/access/rules/${ruleId}`, {
    retryOnNetworkError: false,
  });
}

export async function deleteAccessUser(userId) {
  const response = await http.delete(`/access/users/${userId}`, {
    retryOnNetworkError: false,
  });
  return response;
}
