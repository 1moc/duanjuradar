// Google AdSense configuration stored in settings (ads.adsense). Unconfigured sites serve no ads.txt
// and inject no ads script. Publisher IDs are validated; arbitrary HTML or JS is never stored.
import { sql } from "../db.ts";

export const ADSENSE_KEY = "ads.adsense";
/** Google's public AdSense certification identifier for ads.txt (not a secret). Official value: https://support.google.com/adsense/answer/12171612 */
export const ADS_TXT_CERT = "f08c47fec0942fa0";
const PUBLISHER = /^pub-\d{16}$/;

export interface AdsenseSettings {
  publisherId: string | null;
  autoAds: boolean;
  serveAdsTxt: boolean;
}

const EMPTY: AdsenseSettings = { publisherId: null, autoAds: false, serveAdsTxt: false };

export class AdsenseInputError extends Error {
  statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = "AdsenseInputError";
  }
}

export function normalizePublisherId(raw: string | null | undefined): string | null {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  if (/<|>|script|javascript:/i.test(text)) {
    throw new AdsenseInputError("发布商 ID 不能包含 HTML 或脚本");
  }
  const match = /^(?:ca-)?(pub-\d{16})$/i.exec(text.replace(/\s+/g, ""));
  if (!match) throw new AdsenseInputError("发布商 ID 必须是 pub- 加 16 位数字（也可粘贴 ca-pub-…）");
  return match[1]!.toLowerCase();
}

export function parseAdsenseInput(input: { publisherId?: string | null; autoAds?: unknown; serveAdsTxt?: unknown }): AdsenseSettings {
  const publisherId = normalizePublisherId(input.publisherId);
  const autoAds = input.autoAds === true;
  // ads.txt is only meaningful with a publisher ID; default to serving it once an ID is saved unless turned off.
  const serveAdsTxt = publisherId ? input.serveAdsTxt !== false : false;
  if (autoAds && !publisherId) throw new AdsenseInputError("启用自动广告前请先填写有效的发布商 ID");
  if (input.serveAdsTxt === true && !publisherId) throw new AdsenseInputError("生成 ads.txt 前请先填写有效的发布商 ID");
  return { publisherId, autoAds, serveAdsTxt };
}

function asSettings(value: unknown): AdsenseSettings {
  if (!value || typeof value !== "object") return { ...EMPTY };
  const v = value as Partial<AdsenseSettings>;
  const publisherId = typeof v.publisherId === "string" && PUBLISHER.test(v.publisherId) ? v.publisherId : null;
  return {
    publisherId,
    autoAds: Boolean(v.autoAds) && Boolean(publisherId),
    serveAdsTxt: Boolean(v.serveAdsTxt) && Boolean(publisherId),
  };
}

export async function loadAdsenseSettings(): Promise<AdsenseSettings> {
  const [row] = await sql<{ value: unknown }[]>`SELECT value FROM settings WHERE key = ${ADSENSE_KEY}`;
  return asSettings(row?.value);
}

export async function saveAdsenseSettings(next: AdsenseSettings, actor: string): Promise<AdsenseSettings> {
  await sql`INSERT INTO settings (key, value, updated_by) VALUES (${ADSENSE_KEY}, ${sql.json(next as never)}, ${actor})
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`;
  return next;
}

export function adsTxtBody(publisherId: string): string {
  return `google.com, ${publisherId}, DIRECT, ${ADS_TXT_CERT}\n`;
}

export async function loadAdsTxt(): Promise<string | null> {
  const settings = await loadAdsenseSettings();
  if (!settings.publisherId || !settings.serveAdsTxt) return null;
  return adsTxtBody(settings.publisherId);
}

/** Public head config: absent when unconfigured so the public site is unchanged. */
export async function loadPublicAdsense(): Promise<{ publisherId: string; autoAds: boolean } | null> {
  const settings = await loadAdsenseSettings();
  if (!settings.publisherId) return null;
  return { publisherId: settings.publisherId, autoAds: settings.autoAds };
}
