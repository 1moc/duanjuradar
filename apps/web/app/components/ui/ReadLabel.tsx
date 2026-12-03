/** "阅读 · 12" in the same badge typography as AI 评分. 0 stays visible; null is 未知. */
export function ReadLabel({ views }: { views: number | null | undefined }) {
  const unknown = views == null;
  const title = unknown
    ? "阅读统计暂时不可用"
    : `阅读 ${views} 次（该资讯详情页的第一方浏览次数，自统计开始日起按已保留记录合计，最多保留 400 天，不是独立访客，也不含列表曝光）`;
  return (
    <span
      title={title}
      aria-label={unknown ? "阅读数未知" : `阅读 ${views} 次`}
      data-read-label=""
      className="inline-flex h-[20px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-ink-4 ring-1 ring-inset ring-line-soft"
    >
      <span className="-translate-y-px text-ui-caption-sm font-medium leading-none opacity-80">阅读</span>
      <span className="h-2.5 w-px bg-current opacity-25" aria-hidden="true" />
      <span className="mono translate-y-[0.5px] text-ui-caption-lg font-bold leading-none tabular-nums">{unknown ? "未知" : views}</span>
    </span>
  );
}
