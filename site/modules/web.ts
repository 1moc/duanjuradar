// What the site's modules add to the web pages (site/modules/index.ts).
import type { WebModule } from "@aihot/web/modules";
import dramaBoards from "@aihot/drama-boards/web";

export const WEB_MODULES: readonly WebModule[] = [dramaBoards];
