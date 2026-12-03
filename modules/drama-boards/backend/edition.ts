// Test and server helpers for the uploaded prebuilt workspace.
import path from "node:path";
import { REPO_ROOT } from "@aihot/backend/config";
import { EDITION_PUBLIC_DIR } from "../edition-status.ts";

export { EDITION_PUBLIC_DIR, editionStatus } from "../edition-status.ts";
export { BOARDS_APP_BASE, boardsAppSrc, editionPageForPath, iframeSrcForPath } from "../nav.ts";

export const EDITION_MANIFEST = path.join(EDITION_PUBLIC_DIR, "data/manifest.json");
export const EDITION_FALLBACK_LATEST_DATE = "2026-11-20";
export const EDITION_UPSTREAM_COMMIT = "083b319b1eb7689cd546d31e45a53a0b7a6602f1";

export function editionPublicDir(root = REPO_ROOT): string {
  return path.join(root, EDITION_PUBLIC_DIR);
}
