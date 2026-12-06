// Google Analytics 4 configuration stored in settings (analytics.ga4). Unconfigured sites inject no tag.
// Only a Measurement ID is stored; arbitrary HTML or JS is never accepted.
import { sql } from "../db.ts";

export const GA4_KEY = "analytics.ga4";
/** GA4 Measurement IDs copied from a web data stream: G- plus 10 letters or digits. */
const MEASUREMENT_ID = /^G-[A-Z0-9]{10}$/;
const PLACEHOLDER = "G-XXXXXXXXXX";

export interface Ga4Settings {
  measurementId: string | null;
  enabled: boolean;
}

const EMPTY: Ga4Settings = { measurementId: null, enabled: false };

export class Ga4InputError extends Error {
  statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = "Ga4InputError";
  }
}

export function normalizeMeasurementId(raw: string | null | undefined): string | null {
  const text = String(raw ?? "").trim();
  if (!text) return null;
  if (/[<>]|javascript:/i.test(text)) throw new Ga4InputError("衡量 ID 不能包含 HTML 或脚本");
  const compact = text.replace(/\s+/g, "").toUpperCase();
  if (compact === PLACEHOLDER) throw new Ga4InputError("请粘贴 GA4 数据流中的衡量 ID，不要使用占位符");
  if (!MEASUREMENT_ID.test(compact)) throw new Ga4InputError("衡量 ID 必须是 G- 加 10 位字母或数字（可在 GA4「数据流」里复制）");
  return compact;
}

export function parseGa4Input(input: { measurementId?: string | null; enabled?: unknown }): Ga4Settings {
  const measurementId = normalizeMeasurementId(input.measurementId);
  const enabled = input.enabled === true;
  if (enabled && !measurementId) throw new Ga4InputError("启用 GA4 前请先填写有效的衡量 ID");
  return { measurementId, enabled: enabled && Boolean(measurementId) };
}

function asSettings(value: unknown): Ga4Settings {
  if (!value || typeof value !== "object") return { ...EMPTY };
  const v = value as Partial<Ga4Settings>;
  const measurementId = typeof v.measurementId === "string" && MEASUREMENT_ID.test(v.measurementId) ? v.measurementId : null;
  return { measurementId, enabled: v.enabled === true && Boolean(measurementId) };
}

export async function loadGa4Settings(): Promise<Ga4Settings> {
  const [row] = await sql<{ value: unknown }[]>`SELECT value FROM settings WHERE key = ${GA4_KEY}`;
  return asSettings(row?.value);
}

export async function saveGa4Settings(next: Ga4Settings, actor: string): Promise<Ga4Settings> {
  await sql`INSERT INTO settings (key, value, updated_by) VALUES (${GA4_KEY}, ${sql.json(next as never)}, ${actor})
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`;
  return next;
}

/** Public head config: absent unless an admin enabled a valid Measurement ID. */
export async function loadPublicGa4(): Promise<{ measurementId: string } | null> {
  const settings = await loadGa4Settings();
  if (!settings.enabled || !settings.measurementId) return null;
  return { measurementId: settings.measurementId };
}
