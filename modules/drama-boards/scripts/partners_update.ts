// Production entry for the Hema + Xifan catalog refresh.
// Cron (Asia/Shanghai): 11:00 and 22:00, via partners_update.sh.
// Lock file: $PARTNERS_LOG_DIR/partners-update.lock (default /opt/duanjuradar/var/partners-update).
// Does not open daily-update.lock or douyin-update.lock.
//
// A finished run writes:
//   apps/web/public/boards-app/data/hema/catalog.json
//   apps/web/public/boards-app/data/hema/snapshots/<Beijing stamp>.json
//   apps/web/public/boards-app/data/xifan/catalog.json
//   apps/web/public/boards-app/data/xifan/snapshots/<Beijing stamp>.json
//   apps/web/public/boards-app/data/partners-receipt.json
// and prints that receipt. A failed page keeps the previous list for that page's platform
// section and is named in the receipt; the other platform is still saved.
import { partnersDataDir, partnerHeaders, allowedPartnerUrl, runPartners } from "../backend/partners-update.ts";

const GAP_MS = gapMs();

function gapMs(): number {
  const raw = process.env.PARTNERS_GAP_MS;
  if (!raw) return 400;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 400;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function liveFetch(url: string, hops = 0): Promise<{ status: number; text: string }> {
  if (!allowedPartnerUrl(url)) throw new Error(`refusing ${url}`);
  let last = "fetch failed";
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: partnerHeaders(url),
        redirect: "manual",
        signal: AbortSignal.timeout(20_000),
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location || hops >= 2) throw new Error(`redirect ${response.status}`);
        const next = new URL(location, url).toString();
        if (!allowedPartnerUrl(next)) throw new Error(`refusing redirect ${next}`);
        return liveFetch(next, hops + 1);
      }
      const text = await response.text();
      if (response.status === 429 || response.status >= 500) {
        last = `HTTP ${response.status}`;
        await sleep(GAP_MS * (attempt + 1));
        continue;
      }
      return { status: response.status, text };
    } catch (error) {
      if (error instanceof Error && error.message.startsWith("refusing")) throw error;
      last = error instanceof Error ? error.message : String(error);
      await sleep(GAP_MS * (attempt + 1));
    }
  }
  throw new Error(last);
}

const receipt = await runPartners({ fetch: liveFetch, dest: partnersDataDir(), gapMs: GAP_MS });
console.log(JSON.stringify(receipt));
if (receipt.hema.errors.length > 0 || receipt.xifan.errors.length > 0) process.exitCode = 1;
