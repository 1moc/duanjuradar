import { cachedPage, pageHeaders, pagePathname } from "@aihot/web/lib/api.server";
import { editionStatus } from "../edition-status.ts";
import { iframeSrcForPath } from "../nav.ts";
import type { EditionPage } from "./workspace-types.ts";

export { pageHeaders as headers };

export async function loader({ request }: { request: Request }) {
  const pathname = pagePathname(request);
  const status = editionStatus();
  return cachedPage(300, {
    ok: true as const,
    ...status,
    src: iframeSrcForPath(pathname),
  } satisfies EditionPage);
}
