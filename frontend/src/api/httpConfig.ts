export const HTTP_ENDPOINT_CONFIG: Record<string, { timeout?: number; retries?: number }> = {
  "/cleanroom/dashboard": { timeout: 8000, retries: 1 },
  "/import-part/dashboard": { timeout: 8000, retries: 1 },
  "/material/dashboard": { timeout: 8000, retries: 1 },
  "/adhesive/dashboard": { timeout: 8000, retries: 1 },
  "/prototype/dashboard": { timeout: 8000, retries: 1 },
  "/measurement/dashboard": { timeout: 8000, retries: 1 },
  "/internal-change/dashboard": { timeout: 8000, retries: 1 },
  "/nozzle/dashboard": { timeout: 8000, retries: 1 },
};
