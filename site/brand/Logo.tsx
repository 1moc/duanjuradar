// 短剧雷达原创标识：同心扫描弧与波束。Wordmark 是标记加站名；RingMark 是可旋转的标记，用于侧栏与加载。
import { SITE } from "../site.ts";

/** The brand mark, drawn in currentColor so header and mobile chrome stay on theme. */
export function RadarMark({ className = "", spinning = false, size }: { className?: string; spinning?: boolean; size?: number }) {
  return (
    <svg viewBox="0 0 32 32" className={className} width={size} height={size} aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeLinecap="round">
        <circle cx="16" cy="16" r="13" strokeWidth="1.4" opacity="0.35" />
        <circle cx="16" cy="16" r="8.6" strokeWidth="1.5" opacity="0.6" />
        <circle cx="16" cy="16" r="4.4" strokeWidth="1.6" />
      </g>
      <g style={spinning ? { transformOrigin: "16px 16px", animation: "spin-slow 1.4s linear infinite" } : undefined}>
        <path d="M16 16 L26.2 8.4 A13 13 0 0 1 27.4 18.2 Z" fill="currentColor" opacity="0.28" />
        <path d="M16 16 L26.2 8.4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </g>
      <circle cx="16" cy="16" r="1.8" fill="currentColor" />
    </svg>
  );
}

export function Wordmark({ size = 24, className = "", title = SITE.name }: { size?: number; className?: string; title?: string }) {
  const mark = Math.round(size * 1.15);
  return (
    <span className={`inline-flex items-center gap-[0.35em] font-black leading-none tracking-[-0.03em] ${className}`} style={{ fontSize: Math.round(size * 0.92) }} aria-label={title} role="img">
      <RadarMark className="shrink-0 text-accent" size={mark} />
      <span aria-hidden="true">{SITE.name}</span>
    </span>
  );
}

/** A radar mark; spinning, it is the loader. */
export function RingMark({ className = "", spinning = false }: { className?: string; spinning?: boolean }) {
  return <RadarMark className={className} spinning={spinning} />;
}
