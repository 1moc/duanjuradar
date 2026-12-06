// Official Google tag for a GA4 Measurement ID.
// Install: https://developers.google.com/tag-platform/gtagjs
// gtag('config', id) is what sends the page view to that stream. The ID is re-checked here so a
// bad value from the public meta payload cannot become a script URL or inline source.

const MEASUREMENT_ID = /^G-[A-Z0-9]{10}$/;
const PLACEHOLDER = "G-XXXXXXXXXX";

export interface Ga4Head {
  src: string;
  inline: string;
}

export function ga4Head(input: { pathname: string; measurementId: string | null | undefined }): Ga4Head | null {
  if (input.pathname === "/admin" || input.pathname.startsWith("/admin/")) return null;
  const id = input.measurementId ?? "";
  if (id === PLACEHOLDER || !MEASUREMENT_ID.test(id)) return null;
  return {
    src: `https://www.googletagmanager.com/gtag/js?id=${id}`,
    inline: [
      "window.dataLayer = window.dataLayer || [];",
      "function gtag(){dataLayer.push(arguments);}",
      "gtag('js', new Date());",
      `gtag('config', '${id}');`,
    ].join("\n"),
  };
}
