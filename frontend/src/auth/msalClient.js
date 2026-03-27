import { PublicClientApplication } from "@azure/msal-browser";

const isBrowser = typeof window !== "undefined";
const tenantId = (import.meta.env.VITE_AAD_TENANT_ID || "").trim();
const clientId = (import.meta.env.VITE_AAD_CLIENT_ID || "").trim();
const redirectOverride = (import.meta.env.VITE_AAD_REDIRECT_URI || "").trim();
const authorityOverride = (import.meta.env.VITE_AAD_AUTHORITY || "").trim();
const scopesEnv = (import.meta.env.VITE_AAD_SCOPES || "openid profile email").trim();

const authority =
  authorityOverride ||
  (tenantId ? `https://login.microsoftonline.com/${tenantId}` : undefined);
const redirectUri =
  redirectOverride || (isBrowser ? `${window.location.origin}/auth/callback` : undefined);

const requestedScopes = scopesEnv
  .split(",")
  .map((scope) => scope.trim())
  .filter(Boolean);

let msalInstance = null;

// ตรวจสอบว่า crypto API พร้อมใช้งาน (ต้องใช้ secure context - HTTPS)
const isCryptoAvailable = isBrowser && (
  typeof window.crypto !== "undefined" && 
  typeof window.crypto.subtle !== "undefined"
);

// ตรวจสอบว่า tenantId และ clientId ไม่ใช่ placeholder values
const hasValidConfig = 
  tenantId && 
  clientId && 
  tenantId !== "your-tenant-id-here" && 
  clientId !== "your-client-id-here" &&
  !tenantId.includes("your-") &&
  !clientId.includes("your-");

if (isBrowser && hasValidConfig && isCryptoAvailable) {
  try {
    msalInstance = new PublicClientApplication({
      auth: {
        clientId,
        authority,
        redirectUri,
      },
      cache: {
        cacheLocation: "localStorage",
        storeAuthStateInCookie: false,
      },
      system: {
        allowNativeBroker: false,
      },
    });

    // MSAL v3 ต้อง initialize เสร็จก่อนจึงจะเรียก API อื่นได้
    msalInstance
      .initialize()
      .then(() => msalInstance.handleRedirectPromise())
      .catch((error) => {
        console.warn("[SSO] MSAL initialization failed (SSO will be disabled):", error.message);
        msalInstance = null;
      });
  } catch (error) {
    console.warn("[SSO] MSAL setup failed (SSO will be disabled):", error.message);
    msalInstance = null;
  }
} else if (isBrowser && hasValidConfig && !isCryptoAvailable) {
  console.warn("[SSO] Crypto API not available. MSAL requires HTTPS for secure context. SSO will be disabled.");
}

export const loginRequest = {
  scopes: requestedScopes.length > 0 ? requestedScopes : ["openid", "profile", "email"],
};

export const ssoEnabled = Boolean(msalInstance);
export { msalInstance };
