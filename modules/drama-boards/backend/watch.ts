/** Validate a Hongguo official player URL for a specific drama id. No invented addresses. */
const HOSTS = new Set(["hongguoduanju.com", "www.hongguoduanju.com"]);

export function officialWatchUrl(dramaId: string, raw: string | null | undefined): string | null {
  if (!dramaId || !raw) return null;
  if (/[\u0000-\u001F]/.test(raw) || /^\s*javascript:/i.test(raw) || /^\s*data:/i.test(raw) || /^\s*vbscript:/i.test(raw)) {
    return null;
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (!HOSTS.has(host)) return null;
  if (url.pathname !== `/player/${dramaId}`) return null;
  if (url.search) return null;
  url.hash = "";
  url.hostname = host;
  return url.toString();
}

export const HONGGUO_PLAYER_HOSTS = [...HOSTS];
