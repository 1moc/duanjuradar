import assert from "node:assert/strict";
import { test } from "node:test";
import { estimateLlmCost, isDeepSeekFlashModel, isDeepSeekPeakUtc } from "@aihot/backend/providers/llm-prices";

test("deepseek-flash is recognised and unknown models stay unpriced", () => {
  assert.equal(isDeepSeekFlashModel("deepseek-flash"), true);
  assert.equal(isDeepSeekFlashModel("DeepSeek-Flash"), true);
  assert.equal(isDeepSeekFlashModel("deepseek-v4.1-flash-1017"), true);
  assert.equal(isDeepSeekFlashModel("glm-5.3-flash"), false);
  assert.equal(estimateLlmCost({ model: "glm-5.3-flash", usage: { prompt_tokens: 1000, completion_tokens: 100 } }), null);
  assert.equal(estimateLlmCost({ model: "deepseek-flash", usage: null }), null);
  assert.equal(estimateLlmCost({ model: "deepseek-flash", usage: { total_tokens: 10 } }), null);
});

test("weekday UTC peak windows match the official DeepSeek schedule", () => {
  // Monday 2026-11-23 02:00 UTC is peak; 05:00 UTC is the off-peak gap; 09:59 peak; 10:00 off-peak.
  assert.equal(isDeepSeekPeakUtc(new Date("2026-11-23T02:00:00Z")), true);
  assert.equal(isDeepSeekPeakUtc(new Date("2026-11-23T05:00:00Z")), false);
  assert.equal(isDeepSeekPeakUtc(new Date("2026-11-23T09:59:00Z")), true);
  assert.equal(isDeepSeekPeakUtc(new Date("2026-11-23T10:00:00Z")), false);
  assert.equal(isDeepSeekPeakUtc(new Date("2026-11-21T02:00:00Z")), false); // Saturday
  assert.equal(isDeepSeekPeakUtc(new Date("2026-11-22T08:00:00Z")), false); // Sunday
});

test("off-peak and peak estimates use official per-million rates and are not recorded as free when priced", () => {
  const usage = {
    prompt_tokens: 1_000_000,
    completion_tokens: 1_000_000,
    prompt_cache_hit_tokens: 400_000,
  };
  const off = estimateLlmCost({ model: "deepseek-flash", usage, at: new Date("2026-11-22T12:00:00Z") });
  // 400k * 0.003 + 600k * 0.15 + 1M * 0.60 = 0.0012 + 0.09 + 0.60 = 0.6912
  assert.ok(off);
  assert.equal(off.currency, "USD");
  assert.equal(off.basis, "estimated");
  assert.equal(off.amount, 0.6912);

  const peak = estimateLlmCost({ model: "deepseek-flash", usage, at: new Date("2026-11-23T07:00:00Z") });
  // 400k * 0.006 + 600k * 0.30 + 1M * 1.20 = 0.0024 + 0.18 + 1.20 = 1.3824
  assert.ok(peak);
  assert.equal(peak.amount, 1.3824);

  const viaDetails = estimateLlmCost({
    model: "deepseek-flash",
    usage: { prompt_tokens: 1000, completion_tokens: 0, prompt_tokens_details: { cached_tokens: 1000 } },
    at: new Date("2026-11-22T12:00:00Z"),
  });
  assert.ok(viaDetails);
  assert.equal(viaDetails.amount, 0.000003);
});
