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

export function initAnalytics(): void {
  inject({ beforeSend });
}
