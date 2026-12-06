// Small site-wide facts for the web shell (e.g. the changelog red-dot anchor).
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import type { ChangelogResponse, SiteMeta } from "@aihot/contracts/site";
import { REPO_ROOT } from "../config.ts";
import { loadPublicAdsense } from "./adsense.ts";
import { loadPublicGa4 } from "./ga4.ts";
import { loadSiteVerificationTags } from "./webmaster.ts";

let changelogCache: ChangelogResponse | null = null;
let changelogRevision = "";

/** Changelog is published as a data file of the site (site/changelog.json), newest first. */
export function loadChangelog(): ChangelogResponse {
  const file = path.join(REPO_ROOT, "site/changelog.json");
  const stat = statSync(file);
  const revision = `${stat.mtimeMs}:${stat.size}:${stat.ino}`;
  if (!changelogCache || revision !== changelogRevision) {
    const updated = JSON.parse(readFileSync(file, "utf8")) as ChangelogResponse;
    changelogCache = updated;
    changelogRevision = revision;
  }
  return changelogCache;
}

export async function siteMeta(): Promise<SiteMeta> {
  const [siteVerification, adsense, ga4] = await Promise.all([loadSiteVerificationTags(), loadPublicAdsense(), loadPublicGa4()]);
  return { changelogVersion: loadChangelog().latestVersion, siteVerification, adsense, ga4 };
}
