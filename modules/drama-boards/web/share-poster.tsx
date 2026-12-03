import { lazy, Suspense, useState, type ReactNode } from "react";
import { BarButton } from "@aihot/web/components/shell/PhoneBar";
import { IconImage } from "@aihot/web/components/icons";

const PosterSheet = lazy(() => import("@aihot/web/features/item/PosterSheet"));

export function SharePosterButton({
  src,
  title,
  fileName,
  variant = "text",
}: {
  src: string;
  title: string;
  fileName: string;
  variant?: "text" | "bar";
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {variant === "bar" ? (
        <BarButton label="生成分享海报" onClick={() => setOpen(true)}><IconImage size={20} /></BarButton>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="text-ui-label font-medium text-accent underline-offset-2 hover:underline"
        >
          生成分享海报
        </button>
      )}
      {open ? (
        <Suspense fallback={null}>
          <PosterSheet src={src} title={title} fileName={fileName} open={open} onClose={() => setOpen(false)} />
        </Suspense>
      ) : null}
    </>
  );
}

/** Phone-bar icon plus an in-page text button for the desktop heading. */
export function SharePosterActions({
  src,
  title,
  fileName,
  extraBar,
}: {
  src: string;
  title: string;
  fileName: string;
  extraBar?: ReactNode;
}) {
  return (
    <div className="flex items-center justify-end gap-1">
      {extraBar}
      <SharePosterButton src={src} title={title} fileName={fileName} variant="bar" />
    </div>
  );
}
