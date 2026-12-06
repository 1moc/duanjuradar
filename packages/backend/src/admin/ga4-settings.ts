// Admin GA4 settings. Does not create an Analytics property or send events by itself.
import type { AdminGa4Settings, BeforeJson } from "@aihot/contracts/admin";
import { audit } from "../audit.ts";
import { Ga4InputError, loadGa4Settings, parseGa4Input, saveGa4Settings } from "../site/ga4.ts";

export async function ga4SettingsOverview(): Promise<BeforeJson<AdminGa4Settings>> {
  const settings = await loadGa4Settings();
  return { measurementId: settings.measurementId ?? "", enabled: settings.enabled };
}

export async function updateGa4Settings(input: { measurementId?: string | null; enabled?: unknown }, actor: string) {
  try {
    const next = parseGa4Input(input);
    const before = await loadGa4Settings();
    await saveGa4Settings(next, actor);
    await audit(actor, "settings.ga4", "settings:ga4", null, before, next);
    return ga4SettingsOverview();
  } catch (error) {
    if (error instanceof Ga4InputError) throw error;
    throw error;
  }
}
