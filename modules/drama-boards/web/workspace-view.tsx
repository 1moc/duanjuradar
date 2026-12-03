import { useLoaderData, useLocation } from "react-router";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import { iframeSrcForPath } from "../nav.ts";
import { BoardDateLine, DataNote, Subnav } from "./ui.tsx";
import type { EditionPage } from "./workspace-types.ts";

export default function BoardsWorkspacePage() {
  const data = useLoaderData() as EditionPage;
  const location = useLocation();
  const src = iframeSrcForPath(location.pathname);
  const current = location.pathname.replace(/\/+$/, "") || "/boards";
  return (
    <div className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
      <PhoneBar title="短剧榜单" />
      <header className="pt-2">
        <p className="text-ui-caption font-medium tracking-wide text-ink-4">短剧榜单</p>
        <h1 className="mt-1 text-title-md text-ink">红果短剧公开榜单工作区</h1>
        <BoardDateLine date={data.latestDate} generatedAt={data.generatedAt} historyDays={data.historyDays} />
        <p className="mt-1.5 text-ui-label leading-relaxed text-ink-3">
          这是运营者上传的本地修改版预构建页面，不是本站对红果短剧的实时采集
          {data.sourceLabel ? `。数据来源标注：${data.sourceLabel}` : "。"}
        </p>
        <Subnav current={current} />
      </header>
      <iframe
        title="短剧榜单工作区"
        src={src}
        className="mt-4 w-full rounded-card border border-line-soft bg-bg"
        style={{ minHeight: "78vh", height: "78vh" }}
        referrerPolicy="same-origin"
      />
      <DataNote date={data.latestDate} />
    </div>
  );
}
