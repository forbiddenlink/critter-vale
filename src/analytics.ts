import { inject } from "@vercel/analytics";
import type { BeforeSend } from "@vercel/analytics";

// /c/<token> share links encode a player-named critter in the path, so those events are
// dropped. Every other URL is sent without its query string or hash.
export const beforeSend: BeforeSend = (event) => {
  try {
    const url = new URL(event.url);
    if (url.pathname.startsWith("/c/")) return null;
    url.search = "";
    url.hash = "";
    return { ...event, url: url.toString() };
  } catch {
    return null;
  }
};

// The package detects dev mode from process.env.NODE_ENV, which Vite does not define in the
// browser, so under `vite dev` it would request /_vercel/insights/script.js and 404. Only
// production builds load the script.
export function initAnalytics(): void {
  if (!import.meta.env.PROD) return;
  inject({ beforeSend });
}
