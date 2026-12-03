// Admin AdSense settings. Does not apply for a publisher account or enable ads at Google.
import type { AdminAdsenseSettings, BeforeJson } from "@aihot/contracts/admin";
import { audit } from "../audit.ts";
import { adsTxtBody, AdsenseInputError, loadAdsenseSettings, parseAdsenseInput, saveAdsenseSettings } from "../site/adsense.ts";

export async function adsenseSettingsOverview(): Promise<BeforeJson<AdminAdsenseSettings>> {
  const settings = await loadAdsenseSettings();
  return {
    publisherId: settings.publisherId ?? "",
    autoAds: settings.autoAds,
    serveAdsTxt: settings.serveAdsTxt,
    adsTxt: settings.publisherId ? adsTxtBody(settings.publisherId) : null,
    adsTxtPath: "/ads.txt",
  };
}

export async function updateAdsenseSettings(input: { publisherId?: string | null; autoAds?: unknown; serveAdsTxt?: unknown }, actor: string) {
  try {
    const next = parseAdsenseInput(input);
    const before = await loadAdsenseSettings();
    await saveAdsenseSettings(next, actor);
    await audit(actor, "settings.adsense", "settings:adsense", null, before, next);
    return adsenseSettingsOverview();
  } catch (error) {
    if (error instanceof AdsenseInputError) throw error;
    throw error;
  }
}
