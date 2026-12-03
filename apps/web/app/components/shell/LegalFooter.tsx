import { Link } from "react-router";
import { POLICY } from "@aihot/site";

const LINKS = [
  { to: "/about", label: "关于" },
  { to: "/contact", label: "联系我们" },
  { to: "/terms", label: POLICY.terms.name },
  { to: "/privacy", label: "隐私说明" },
] as const;

/** Persistent, crawlable legal links for AdSense-style site readiness. Used in the desktop sidebar and at the bottom of public pages. */
export function LegalFooter({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  return (
    <nav className={className} aria-label="关于、联系与法律信息">
      <ul className={`flex flex-wrap ${compact ? "justify-center gap-x-2 gap-y-0.5" : "justify-center gap-x-4 gap-y-1"}`}>
        {LINKS.map((l) => (
          <li key={l.to}>
            <Link viewTransition to={l.to} className="hover:text-ink-2">
              {l.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
