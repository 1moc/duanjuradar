/**
 * Official list-price estimates for LLM receipts. Unknown models stay `null`
 * (never recorded as 0 / free). These are published token rates, not invoices,
 * so the basis is `estimated`.
 *
 * DeepSeek Flash rates checked 2026-11-23 from
 * https://api-docs.deepseek.com/quick_start/pricing/
 * (model name deepseek-flash is served as DeepSeek-V4.1-Flash-1017).
 * USD per 1M tokens:
 *   cache-hit input  $0.003 off-peak / $0.006 peak
 *   cache-miss input $0.15  off-peak / $0.30  peak
 *   output           $0.60  off-peak / $1.20  peak
 * Peak windows: Monday–Friday 01:00–04:00 and 06:00–10:00 UTC, excluding
 * Chinese public holidays. This table encodes the weekday windows only;
 * holiday calendars are not bundled, so a holiday that should be off-peak may
 * be priced at the weekday peak rate (high, not free).
 */
export type LlmCost = { amount: number; currency: "USD"; basis: "estimated" };

const PER_MILLION = 1_000_000;

const DEEPSEEK_FLASH = {
  offPeak: { inputHit: 0.003, inputMiss: 0.15, output: 0.60 },
  peak: { inputHit: 0.006, inputMiss: 0.30, output: 1.20 },
} as const;

/** Weekday peak windows as UTC minutes from midnight; end is exclusive. */
const PEAK_WINDOWS: Array<[number, number]> = [
  [1 * 60, 4 * 60],
  [6 * 60, 10 * 60],
];

export function isDeepSeekFlashModel(model: string | null | undefined): boolean {
  if (!model) return false;
  const name = model.trim().toLowerCase();
  return name === "deepseek-flash" || name.startsWith("deepseek-flash-") || name === "deepseek-v4.1-flash-1017";
}

export function isDeepSeekPeakUtc(at: Date): boolean {
  const day = at.getUTCDay(); // 0 Sun … 6 Sat
  if (day === 0 || day === 6) return false;
  const minutes = at.getUTCHours() * 60 + at.getUTCMinutes();
  return PEAK_WINDOWS.some(([start, end]) => minutes >= start && minutes < end);
}

function numberField(usage: Record<string, unknown>, keys: string[]): number | null {
  for (const key of keys) {
    const raw = usage[key];
    if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) return raw;
    if (typeof raw === "string" && raw.trim() && Number.isFinite(Number(raw))) {
      const n = Number(raw);
      if (n >= 0) return n;
    }
  }
  return null;
}

function cachedTokens(usage: Record<string, unknown>): number {
  const direct = numberField(usage, ["prompt_cache_hit_tokens", "prompt_cached_tokens", "cached_tokens"]);
  if (direct != null) return direct;
  const details = usage.prompt_tokens_details;
  if (details && typeof details === "object" && !Array.isArray(details)) {
    const nested = numberField(details as Record<string, unknown>, ["cached_tokens", "cache_hit_tokens"]);
    if (nested != null) return nested;
  }
  return 0;
}

/**
 * Estimate the USD cost of one chat-completions call from official list prices.
 * Returns null when the model has no verified table or usage cannot be parsed.
 */
export function estimateLlmCost(opts: {
  model: string | null | undefined;
  usage: unknown;
  at?: Date;
}): LlmCost | null {
  if (!isDeepSeekFlashModel(opts.model)) return null;
  if (!opts.usage || typeof opts.usage !== "object" || Array.isArray(opts.usage)) return null;
  const usage = opts.usage as Record<string, unknown>;
  const prompt = numberField(usage, ["prompt_tokens", "input_tokens"]);
  const output = numberField(usage, ["completion_tokens", "output_tokens"]);
  if (prompt == null && output == null) return null;
  const promptTokens = prompt ?? 0;
  const outputTokens = output ?? 0;
  if (promptTokens === 0 && outputTokens === 0) {
    // A recorded zero-token call can be priced at 0; that is a measured empty
    // usage, not a missing price table.
  }
  let hit = cachedTokens(usage);
  if (hit > promptTokens) hit = promptTokens;
  const missField = numberField(usage, ["prompt_cache_miss_tokens", "prompt_uncached_tokens"]);
  const miss = missField != null ? Math.max(0, missField) : Math.max(0, promptTokens - hit);
  const rates = isDeepSeekPeakUtc(opts.at ?? new Date()) ? DEEPSEEK_FLASH.peak : DEEPSEEK_FLASH.offPeak;
  const amount = (hit * rates.inputHit + miss * rates.inputMiss + outputTokens * rates.output) / PER_MILLION;
  // Keep a stable, small precision so admin sums are readable; do not clamp a
  // positive usage down to 0.
  const rounded = Math.round(amount * 1e8) / 1e8;
  return { amount: rounded, currency: "USD", basis: "estimated" };
}
