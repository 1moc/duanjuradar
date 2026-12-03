// Share poster: the server-rendered poster (with a QR code to the page), to save or hand to the
// system share sheet. Loaded on demand; a bottom sheet on phones, centred above.
// Multi-page board/journal posters preview one bounded image at a time and can save each page or a zip.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { SITE } from "@aihot/site";
import { Sheet } from "../../components/ui/Sheet";
import { IconDownload, IconShare } from "../../components/icons";

type Manifest = { pages: number; items: { page: number; path: string }[]; zip?: string };

export default function PosterSheet({
  id,
  title,
  open,
  onClose,
  src,
  fileName,
}: {
  id?: string;
  title: string;
  open: boolean;
  onClose: () => void;
  src?: string;
  fileName?: string;
}) {
  const resolvedSrc = src ?? (id ? `/og/posters/${id}.png` : "");
  const downloadName = fileName ?? `${SITE.mcpPrefix}-${id ?? "poster"}.png`;
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [canShareFile, setCanShareFile] = useState(false);
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [page, setPage] = useState(1);
  const frameRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const pages = manifest?.pages ?? 1;
  const currentSrc = useMemo(() => {
    if (manifest && pages > 1) {
      const item = manifest.items.find((it) => it.page === page);
      return item?.path ?? resolvedSrc;
    }
    return resolvedSrc;
  }, [manifest, page, pages, resolvedSrc]);
  const currentName = pages > 1 ? downloadName.replace(/\.png$/i, `-p${page}.png`) : downloadName;
  const zipHref = manifest?.zip ?? (resolvedSrc.endsWith(".png") ? resolvedSrc.replace(/\.png$/i, ".zip") : "");

  useEffect(() => {
    if (!open) return;
    setLoaded(false);
    setFailed(false);
    setManifest(null);
    setPage(1);
    try {
      setCanShareFile(!!navigator.canShare?.({ files: [new File([], "p.png", { type: "image/png" })] }));
    } catch {
      setCanShareFile(false);
    }
    if (!resolvedSrc.endsWith(".png")) return;
    const jsonUrl = resolvedSrc.replace(/\.png$/i, ".json");
    let cancelled = false;
    fetch(jsonUrl, { headers: { accept: "application/json" } })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.items) || data.pages < 1) return;
        setManifest(data as Manifest);
      })
      .catch(() => {
        // Single-image posters have no manifest; the png still loads below.
      });
    return () => { cancelled = true; };
  }, [open, resolvedSrc]);

  // Remounting the img (key=currentSrc) always fires onLoad, including cached pages.
  // Also mark cached images loaded in layout so a later effect cannot leave opacity-0 after onLoad already ran.
  useLayoutEffect(() => {
    setFailed(false);
    if (frameRef.current) frameRef.current.scrollTop = 0;
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) setLoaded(true);
    else setLoaded(false);
  }, [currentSrc]);

  async function share() {
    try {
      const blob = await (await fetch(currentSrc)).blob();
      await navigator.share({ files: [new File([blob], currentName, { type: "image/png" })], title });
    } catch {
      // cancelled or unsupported: saving stays available
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="分享海报" centered>
      <div className="flex flex-col items-center px-5 sm:px-7">
        <div ref={frameRef} className="relative w-full max-w-[min(360px,calc((88dvh-200px)*0.75))] max-h-[min(70dvh,720px)] overflow-y-auto overflow-x-hidden rounded-card border border-line bg-bg-sunk">
          {!loaded && !failed && <div className="absolute inset-0 min-h-48 animate-pulse bg-[linear-gradient(110deg,transparent_30%,rgba(255,255,255,0.35)_50%,transparent_70%)] bg-[length:200%_100%]" />}
          {failed ? (
            <p className="grid min-h-48 place-items-center px-6 py-10 text-center text-ui-label text-ink-3">海报生成失败，请稍后再试。</p>
          ) : (
            <img
              key={currentSrc}
              ref={imgRef}
              src={open ? currentSrc : undefined}
              alt={`${title} · 分享海报${pages > 1 ? ` 第 ${page}/${pages} 页` : ""}`}
              className={`w-full h-auto transition-[opacity,transform] duration-[250ms] ${loaded ? "scale-100 opacity-100" : "scale-[0.985] opacity-0"}`}
              onLoad={() => setLoaded(true)}
              onError={() => setFailed(true)}
            />
          )}
        </div>
        {pages > 1 && (
          <div className="mt-3 flex w-full max-w-[360px] items-center justify-between gap-2">
            <button type="button" disabled={page <= 1} onClick={() => setPage((n) => Math.max(1, n - 1))} className="inline-flex h-9 items-center rounded-full border border-line-strong bg-surface px-3 text-ui-label font-medium text-ink disabled:opacity-40">上一页</button>
            <p className="text-ui-caption-lg text-ink-3">第 {page} / {pages} 页</p>
            <button type="button" disabled={page >= pages} onClick={() => setPage((n) => Math.min(pages, n + 1))} className="inline-flex h-9 items-center rounded-full border border-line-strong bg-surface px-3 text-ui-label font-medium text-ink disabled:opacity-40">下一页</button>
          </div>
        )}
        <p className="mt-3 text-ui-caption-lg text-ink-3">{pages > 1 ? "可预览每一页，长按或保存单页，也可一次保存全部" : "长按图片可保存或发送给朋友"}</p>
        <div className="mt-3 flex w-full max-w-[360px] flex-wrap gap-2">
          <a
            href={currentSrc}
            download={currentName}
            className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-accent text-ui-body-sm font-medium text-accent-contrast transition-colors hover:bg-accent-ink lg:h-10 sm:text-ui-label-lg"
          >
            <IconDownload size={15} /> {pages > 1 ? "保存本页" : "保存图片"}
          </a>
          {pages > 1 && zipHref && (
            <a
              href={zipHref}
              download={downloadName.replace(/\.png$/i, ".zip")}
              className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-line-strong bg-surface text-ui-body-sm font-medium text-ink transition-colors hover:border-ink-4 lg:h-10 sm:text-ui-label-lg"
            >
              <IconDownload size={15} /> 保存全部
            </a>
          )}
          {canShareFile && (
            <button type="button" onClick={share} className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-line-strong bg-surface text-ui-body-sm font-medium text-ink transition-colors hover:border-ink-4 lg:h-10 sm:text-ui-label-lg">
              <IconShare size={15} /> 分享
            </button>
          )}
        </div>
      </div>
    </Sheet>
  );
}
