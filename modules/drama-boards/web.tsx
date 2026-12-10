import { defineWebModule } from "@aihot/web/modules";
import { IconChart, IconFlame, IconGrid, IconSparkles, IconBolt } from "@aihot/web/components/icons";
import { BOARDS_NAV_ITEMS, BOARDS_SECTION, BOARDS_TAB } from "./nav.ts";

const ICONS: Record<string, typeof IconChart> = {
  "/boards": IconChart,
  "/boards/lists": IconFlame,
  "/boards/lists/hot": IconFlame,
  "/boards/lists/real": IconFlame,
  "/boards/lists/ai": IconSparkles,
  "/boards/lists/comic": IconGrid,
  "/boards/actors": IconGrid,
  "/boards/movers": IconSparkles,
  "/boards/potential": IconBolt,
  "/boards/tags": IconGrid,
  "/boards/structure": IconChart,
};

export default defineWebModule({
  name: "drama-boards",
  agent: () => import("./web/agent.ts"),
  sidebar: {
    section: BOARDS_SECTION,
    items: BOARDS_NAV_ITEMS.map((item) => ({
      ...item,
      icon: ICONS[item.to],
    })),
  },
  tabs: [
    {
      key: BOARDS_TAB.key,
      to: BOARDS_TAB.to,
      label: BOARDS_TAB.label,
      covers: [...BOARDS_TAB.covers],
      icon: IconChart,
    },
  ],
});
