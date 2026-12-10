// Site-only short-drama charts. Public pages render natively in this site's
// layout and read the operator-uploaded snapshot under apps/web/public/boards-app.
// The original repository has no LICENSE; this module does not run its collector
// or talk to Hongguo from this site, and does not copy the upstream brand.
import { defineModule } from "@aihot/contracts/modules";

export default defineModule({
  name: "drama-boards",
  pages: [
    {
      layout: "web/layout.tsx",
      id: "drama-boards-layout",
      pages: [
        { path: "boards", file: "web/overview.tsx" },
        { path: "boards/lppdj", file: "web/lpp-overview.tsx", id: "boards-lppdj" },
        { path: "boards/lists", file: "web/lists.tsx", id: "boards-lists" },
        { path: "boards/lists/:boardId", file: "web/lists.tsx", id: "boards-lists-board" },
        { path: "boards/actors", file: "web/actors.tsx" },
        { path: "boards/actors/:id", file: "web/actor.tsx" },
        { path: "boards/movers", file: "web/movers.tsx" },
        { path: "boards/potential", file: "web/potential.tsx" },
        { path: "boards/tags", file: "web/tags.tsx" },
        { path: "boards/structure", file: "web/structure.tsx" },
        { path: "boards/library", file: "web/library.tsx", id: "boards-library" },
        { path: "boards/library/douyin", file: "web/library.tsx", id: "boards-library-douyin" },
        { path: "boards/library/hema", file: "web/library.tsx", id: "boards-library-hema" },
        { path: "boards/library/xifan", file: "web/library.tsx", id: "boards-library-xifan" },
        { path: "boards/library/lppdj", file: "web/library.tsx", id: "boards-library-lppdj" },
        { path: "boards/journal", file: "web/journal.tsx" },
        { path: "boards/journal/archive", file: "web/journal-archive.tsx", id: "boards-journal-archive" },
        { path: "boards/journal/:slug", file: "web/journal-issue.tsx" },
        { path: "boards/downloads", file: "web/downloads.tsx" },
        { path: "boards/dramas/:id", file: "web/drama.tsx" },
        { path: "boards/about", file: "web/about.tsx" },
      ],
    },
  ],
  apiPaths: [/^\/api\/drama-boards(?:\/|$)/],
});
