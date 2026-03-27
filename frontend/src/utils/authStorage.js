const AUTH_STORAGE_KEY = "authStorage";
const AUTH_EXPIRES_AT_KEY = "authExpiresAt";
const DEFAULT_REMEMBER_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
const AUTH_KEYS = ["token", "role", "email", "name", "user", "userEmail", "username", "userId"];

const decodeJwtPayload = (token) => {
  const raw = String(token || "").trim();
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length < 2) return null;

  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const normalized = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
    if (typeof window !== "undefined" && typeof window.atob === "function") {
      return JSON.parse(window.atob(normalized));
    }
  } catch {
    return null;
  }

  return null;
};

const isJwtExpired = (token) => {
  const payload = decodeJwtPayload(token);
  const expSeconds = Number(payload?.exp);
  if (!Number.isFinite(expSeconds) || expSeconds <= 0) return false;
  return Date.now() >= expSeconds * 1000;
};

const safeGet = (storage, key) => {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
};

const safeSet = (storage, key, value) => {
  try {
    storage.setItem(key, value);
  } catch {
    // ignore storage write errors
  }
};

const safeRemove = (storage, key) => {
  try {
    storage.removeItem(key);
  } catch {
    // ignore storage remove errors
  }
};

const clearAuthStorage = (storage) => {
  if (!storage) return;
  AUTH_KEYS.forEach((key) => safeRemove(storage, key));
  safeRemove(storage, AUTH_STORAGE_KEY);
  safeRemove(storage, AUTH_EXPIRES_AT_KEY);
};

const ensureLocalExpiry = (storage) => {
  const token = safeGet(storage, "token");
  if (!token) return;
  const existing = safeGet(storage, AUTH_EXPIRES_AT_KEY);
  if (!existing) {
    safeSet(storage, AUTH_EXPIRES_AT_KEY, String(Date.now() + DEFAULT_REMEMBER_DURATION_MS));
  }
};

const resolveAuthStorage = () => {
  if (typeof window === "undefined") return null;
  const { localStorage, sessionStorage } = window;

  const sessionHint = safeGet(sessionStorage, AUTH_STORAGE_KEY);
  if (sessionHint === "session") return sessionStorage;

  const localHint = safeGet(localStorage, AUTH_STORAGE_KEY);
  if (localHint === "local") return localStorage;

  const sessionToken = safeGet(sessionStorage, "token");
  if (sessionToken) return sessionStorage;

  const localToken = safeGet(localStorage, "token");
  if (localToken) return localStorage;

  return localStorage;
};

const isLocalAuthExpired = (storage) => {
  if (!storage) return false;
  ensureLocalExpiry(storage);
  const expiresAtRaw = safeGet(storage, AUTH_EXPIRES_AT_KEY);
  if (!expiresAtRaw) return false;
  const expiresAt = Number(expiresAtRaw);
  if (!Number.isFinite(expiresAt)) return false;
  return Date.now() >= expiresAt;
};

export const setAuthSession = (payload, options = {}) => {
  if (typeof window === "undefined") return;
  const { remember = false, ttlMs = DEFAULT_REMEMBER_DURATION_MS } = options;
  const storage = remember ? window.localStorage : window.sessionStorage;
  const otherStorage = remember ? window.sessionStorage : window.localStorage;

  clearAuthStorage(otherStorage);
  safeSet(storage, AUTH_STORAGE_KEY, remember ? "local" : "session");

  if (payload?.token) {
    safeSet(storage, "token", payload.token);
  }

  if (payload?.user) {
    if (payload.user.role) safeSet(storage, "role", payload.user.role);
    if (payload.user.email) safeSet(storage, "email", payload.user.email);
    if (payload.user.name) safeSet(storage, "name", payload.user.name);
    safeSet(storage, "user", JSON.stringify(payload.user));
  }

  if (remember) {
    safeSet(storage, AUTH_EXPIRES_AT_KEY, String(Date.now() + ttlMs));
  } else {
    safeRemove(storage, AUTH_EXPIRES_AT_KEY);
  }
};

export const clearAuthSession = () => {
  if (typeof window === "undefined") return;
  clearAuthStorage(window.sessionStorage);
  clearAuthStorage(window.localStorage);
};

export const getAuthItem = (key) => {
  const storage = resolveAuthStorage();
  if (!storage) return null;
  const token = safeGet(storage, "token");
  if (token && isJwtExpired(token)) {
    clearAuthSession();
    return null;
  }
  if (storage === window.localStorage && isLocalAuthExpired(storage)) {
    clearAuthSession();
    return null;
  }
  return safeGet(storage, key);
};

export const getAuthToken = () => getAuthItem("token");

export const updateStoredUser = (patch = {}) => {
  if (typeof window === "undefined") return;
  const storage = resolveAuthStorage();
  if (!storage) return;
  const raw = safeGet(storage, "user");
  if (!raw) return;
  try {
    const parsed = JSON.parse(raw);
    const nextUser = { ...parsed, ...patch };
    safeSet(storage, "user", JSON.stringify(nextUser));
    if (typeof nextUser.name === "string") safeSet(storage, "name", nextUser.name);
    if (typeof nextUser.email === "string") safeSet(storage, "email", nextUser.email);
    if (typeof nextUser.role === "string") safeSet(storage, "role", nextUser.role);
  } catch {
    // ignore malformed user payload
  }
};

export const getAuthStorageType = () => {
  const storage = resolveAuthStorage();
  if (!storage || typeof window === "undefined") return "unknown";
  if (storage === window.sessionStorage) return "session";
  if (storage === window.localStorage) return "local";
  return "unknown";
};
