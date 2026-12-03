// First-party page-view beacon. Sends only the path (no query, no title, no input).
import { useEffect } from "react";
import { useLocation } from "react-router";

export function PageViewTracker() {
  const { pathname } = useLocation();
  useEffect(() => {
    if (pathname === "/admin" || pathname.startsWith("/admin/")) return;
    const body = JSON.stringify({ path: pathname });
    const url = "/api/site/page-view";
    try {
      if (typeof navigator !== "undefined" && navigator.sendBeacon) {
        navigator.sendBeacon(url, new Blob([body], { type: "application/json" }));
        return;
      }
    } catch {
      // fall through to fetch
    }
    void fetch(url, {
      method: "POST",
      body,
      headers: { "content-type": "application/json" },
      keepalive: true,
      credentials: "same-origin",
    }).catch(() => {});
  }, [pathname]);
  return null;
}
