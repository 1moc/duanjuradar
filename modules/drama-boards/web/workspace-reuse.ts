import { pageReuse } from "@aihot/web/lib/page-reuse";
import type { loader } from "./workspace-data.server.ts";

export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();
