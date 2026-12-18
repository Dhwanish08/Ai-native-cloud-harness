const rawApiUrl = import.meta.env.VITE_API_URL?.trim();

// Empty string uses same-origin relative paths (handled by Vite's dev proxy locally).
export const API_BASE_URL: string =
  rawApiUrl && rawApiUrl.length > 0 ? rawApiUrl.replace(/\/+$/, "") : "";
