import { POLICY, SITE } from "@aihot/site";
import copy from "@aihot/site/pages/contact.md?raw";
import { edgeTtl } from "../lib/api.server";
import { pageMeta } from "../lib/seo";
import { prepareCopy } from "../lib/site-copy";
import { CopyPage, LegalFooterLinks } from "../features/copy/CopyPage";
import type { Screen } from "../components/shell/screens";

export const handle: Screen = { tab: "me" };

const CONTACT = prepareCopy(copy);

export function headers() {
  return edgeTtl(300);
}

export function meta() {
  return pageMeta({
    title: "联系我们",
    description: `如何联系${SITE.name}：公开邮箱、反馈入口，以及个人信息与来源方请求的提交方式。`,
    path: "/contact",
  });
}

export default function ContactPage() {
  return (
    <CopyPage
      doc={CONTACT.doc}
      rendered={CONTACT.rendered}
      eyebrow={SITE.name}
      footer={
        <LegalFooterLinks
          links={[
            { to: "/about", label: `关于 ${SITE.name}` },
            { to: "/privacy", label: "隐私说明" },
            { to: "/terms", label: POLICY.terms.name },
            { to: "/feedback", label: "反馈页" },
          ]}
          note={`联系我们 ${CONTACT.doc.meta["版本"] ?? ""} · ${CONTACT.doc.meta["生效日期"] ?? ""}`}
        />
      }
    />
  );
}
