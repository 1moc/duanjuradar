import { Outlet } from "react-router";
import type { Screen } from "@aihot/web/components/shell/screens";
import "./boards-edition.css";

export const handle: Screen = { tab: "/boards", name: "短剧榜单" };

export default function DramaBoardsLayout() {
  return (
    <div className="dj-edition">
      <Outlet />
    </div>
  );
}
