// 这个行业的分类体系：类别、标签词表、公司（主体）名录，以及防止张冠李戴的身份词典。
// 模型按这里的词表打标签，主题页（topics.json）按标签归类，筛选栏按类别分组。
// 换行业时：类别的 key 会出现在网址里（/all?category=…），上线后就不要再改；标签和名录可以随时增减。

/**
 * 网页上的类别（筛选栏、卡片角标、RSS 分类订阅）。key 是网址和接口里的身份，上线后不要改。
 * section 是日报里的分节标题（几个类别可以共用一节，按这里的顺序排）；guide 告诉结构抽取模型这一类收什么、
 * 和相邻类别的边界在哪（总的归类原则写在 prompts/structure.md 里）。
 * commentary 标出评论类（教程、观点）：日报写过的事又有评论类的后续报道，只占一行快讯（报道它的信源够多时除外）。
 * 没归上类的资料在日报里放进第一个 key 为 industry 的类别所在的节（没有就放最后一节）。
 * tagColor 是飞书推送卡片里跟在标题后面的这一类小标签的颜色（飞书 text_tag 的颜色名）。
 * feedLabel 是分类 RSS 标题里的名字（不写就用 label）。公开接口、RSS 和 MCP 里要把一类并进另一类发布，写在站点设置里（site/site.ts 的 PUBLIC_CATEGORIES）。
 */
export const CATEGORIES = [
  { key: "policy", tagColor: "red", label: "政策监管", feedLabel: "政策监管", section: "政策与监管", guide: "主管部门已经发布或正在推进的政策法规、管理办法、备案公示、标准、约谈、处罚、执法和官方答记者问。重点是监管动作本身；平台自己改规则归平台动态，市场数据或协会活动归行业动态，对政策的评论归观点。" },
  { key: "platform", tagColor: "turquoise", label: "平台动态", feedLabel: "平台动态", section: "平台动态", guide: "短剧与视听平台的规则、分账、流量机制、产品功能、运营活动和官方说明。重点是平台侧变化；平台作为市场主体的融资并购、人事诉讼归商业化或行业动态，平台上单部作品的立项发行归制作发行。" },
  { key: "production", tagColor: "indigo", label: "制作发行", feedLabel: "制作发行", section: "制作与发行", guide: "剧目与项目的立项、制作、编剧演员阵容、排播上线、版权交易、引进或出海发行。重点是内容生产与流通；平台分发规则归平台动态，单部作品的商业分成协议若是行业性机制变化可归商业化。" },
  { key: "business", tagColor: "yellow", label: "商业化", feedLabel: "商业化", section: "商业化", guide: "广告、会员付费、分账结算、融资并购、招股上市、营收披露和商业合作。重点是钱怎么赚、资本怎么动；没有兑现商业后果的发布会或营销预告不要挤进这一类。" },
  { key: "industry", tagColor: "orange", label: "行业动态", feedLabel: "行业动态", section: "行业动态", guide: "已发生的市场数据、协会与展会、经营人事、合作竞争、诉讼和行业舆论事件。新闻由当事人发帖、带有态度，也不因此变成观点。无法明确归入政策、平台、制作或商业化时，也放这里。" },
  { key: "analysis", tagColor: "green", label: "解读", feedLabel: "解读", section: "观察与观点", guide: "对政策、平台规则或市场变化的解释、操作说明与复盘。重点是帮助读者理解如何落地；单纯发布新规归政策监管，只有态度和预测而无做法归观点。", commentary: true },
  { key: "opinion", tagColor: "purple", label: "观点", section: "观察与观点", guide: "重点是作者的解释、判断、主张、预测、评论或访谈观点。讨论市场不自动归行业，作者是名人不自动归观点。", commentary: true },
] as const satisfies ReadonlyArray<{ key: string; tagColor: string; label: string; feedLabel?: string; section: string; guide: string; commentary?: true }>;

/**
 * 这个行业最受关注的一类发布（示例站是新模型）：日报报头的“N 项政策”、改分类后修订已出的报告都按它数。
 * category 是类别，tag 是标签，两者都对上才算；unit 接在数字后面。
 * 没有这样一类的行业设成 null，报头就不显示这个数。
 */
export const RELEASE: { category: string; tag: string; unit: string } | null = { category: "policy", tag: "政策发布", unit: "项政策" };

/** 周报月报的总述可以直接写、不必在报道里找到出处的行业通用词（小写）。站名会自动算进去。 */
export const PLAIN_TERMS: readonly string[] = ["ceo", "ipo", "gmv", "dau", "mau", "rss", "api", "短剧", "微短剧", "竖屏", "分账", "备案"];

/**
 * 内容理解一步给每篇资料判的“内容类型”（写在 prompts/content-understanding.md 里，改了类型要同步改那份提示词）。
 * 评分提示词（prompts/selection-score.md）按类型给五个维度不同的权重。
 */
export const ITEM_TYPES = ["policy_action", "platform_update", "production_release", "industry_event", "industry_report", "opinion_analysis", "explainer"] as const;

// ── 标签词表 ────────────────────────────────────────────────────────────────────────────

/** 每篇资料的第一个标签必须是这些“分类标签”之一。 */
export const CATEGORY_TAGS = [
  "政策发布", "监管执法", "平台动态", "制作发行", "版权交易", "商业化", "行业数据", "监测报告", "出海", "现象/趋势", "观点评论", "业务解读", "行业动态", "其他",
] as const;

/** 可选的主题标签。 */
export const TOPIC_TAGS = [
  "内容审核", "备案登记", "分账结算", "广告变现", "付费会员", "版权", "编剧创作", "演员艺人", "出海发行", "微短剧", "竖屏短剧", "免费短剧", "网络视听", "行业协会",
] as const;

/** 可选的实体标签（公司、机构、平台）。 */
export const ENTITY_TAGS = ["广电总局", "网信办", "新闻出版署", "字节跳动", "红果短剧", "抖音", "快手", "腾讯", "爱奇艺", "优酷", "芒果TV", "阅文", "中文在线"] as const;

/** 模型常写的近义词，统一成词表里的写法。 */
export const TAG_SYNONYMS: Readonly<Record<string, string>> = {
  政策: "政策发布", 监管: "监管执法", 法规: "政策发布", 处罚: "监管执法", 约谈: "监管执法", 办法: "政策发布",
  平台: "平台动态", 规则: "平台动态", 分账: "商业化", 结算: "商业化",
  融资: "商业化", 收购: "商业化", 投资: "商业化", 并购: "商业化", 上市: "商业化", 招股: "商业化",
  "融资/收购": "商业化", 公司动态: "行业动态", 合作: "行业动态", 生态: "行业动态",
  制作: "制作发行", 发行: "制作发行", 排播: "制作发行", 立项: "制作发行",
  版权: "版权交易", 改编: "版权交易", IP: "版权交易", ip: "版权交易",
  数据: "行业数据", 报告: "行业数据", 白皮书: "行业数据", 监测: "监测报告", 盘点: "监测报告",
  出海: "出海", 出海发行: "出海",
  趋势: "现象/趋势", 现象: "现象/趋势", 观点: "观点评论", 评论: "观点评论", 访谈: "观点评论", 解读: "业务解读", 说明: "业务解读", 教程: "业务解读",
  行业: "行业动态", 动态: "行业动态",
};

// ── 公司与主体 ──────────────────────────────────────────────────────────────────────────

/**
 * 公司主题：id → 显示名、卡片上显示的标签（null 表示只用 entity:<id> 归类）、别名。
 * aliases 给结构抽取模型看；orgNames 是这家公司发消息时开头用的组织名（公司、实验室、团队），
 * 在它自己的主题页上读者知道说的是谁，可以省去；otherNames 是公司的其他称呼（官方账号名、子品牌）。
 * 所有这些名字都用来认出说的是哪家公司，比如把事实的主体对到发布方。
 */
export const ENTITIES: Record<string, { name: string; displayTag: string | null; aliases: string[]; orgNames?: string[]; otherNames?: string[] }> = {
  nrta: { name: "国家广播电视总局", displayTag: "广电总局", aliases: ["广电总局", "国家广电总局", "NRTA"], orgNames: ["国家广播电视总局", "广电总局"] },
  cac: { name: "国家互联网信息办公室", displayTag: "网信办", aliases: ["国家网信办", "中央网信办", "CAC"], orgNames: ["国家互联网信息办公室", "国家网信办", "中央网信办"] },
  nppa: { name: "国家新闻出版署", displayTag: "新闻出版署", aliases: ["新闻出版署", "国家新闻出版署", "NPPA"], orgNames: ["国家新闻出版署"] },
  bytedance: { name: "字节跳动", displayTag: "字节跳动", aliases: ["字节跳动", "字节", "抖音", "红果短剧", "红果", "番茄小说", "今日头条", "ByteDance"], orgNames: ["字节跳动", "抖音", "红果短剧"], otherNames: ["抖音精选", "番茄"] },
  kuaishou: { name: "快手", displayTag: "快手", aliases: ["快手", "Kuaishou"], orgNames: ["快手", "北京快手科技"] },
  tencent: { name: "腾讯", displayTag: "腾讯", aliases: ["腾讯", "腾讯视频", "视频号", "企鹅影视", "Tencent"], orgNames: ["腾讯", "腾讯视频", "企鹅影视"], otherNames: ["微信视频号"] },
  iqiyi: { name: "爱奇艺", displayTag: "爱奇艺", aliases: ["爱奇艺", "iQIYI", "Iqiyi"], orgNames: ["爱奇艺"] },
  youku: { name: "优酷", displayTag: "优酷", aliases: ["优酷", "Youku", "大优酷"], orgNames: ["优酷", "阿里大文娱"] },
  mango: { name: "芒果超媒", displayTag: "芒果TV", aliases: ["芒果TV", "芒果超媒"], orgNames: ["芒果超媒", "芒果TV"] },
  bilibili: { name: "哔哩哔哩", displayTag: null, aliases: ["哔哩哔哩", "B站", "Bilibili"], orgNames: ["哔哩哔哩"] },
  xiaohongshu: { name: "小红书", displayTag: null, aliases: ["小红书", "RED"], orgNames: ["小红书"] },
  yuewen: { name: "阅文集团", displayTag: "阅文", aliases: ["阅文", "阅文集团", "起点"], orgNames: ["阅文集团", "阅文"] },
  chineseall: { name: "中文在线", displayTag: "中文在线", aliases: ["中文在线"], orgNames: ["中文在线"] },
  zhangyue: { name: "掌阅", displayTag: null, aliases: ["掌阅", "iReader"], orgNames: ["掌阅"] },
};

/**
 * 身份词典：摘要和标题里出现的公司，必须在原文里也出现过，否则退回原标题、丢掉摘要（防止模型张冠李戴）。
 * 行业没有这个问题时可以留空数组。
 */
export const IDENTITY_LEXICON: ReadonlyArray<{ id: string; name: string; patterns: RegExp[] }> = [
  { id: "nrta", name: "国家广播电视总局", patterns: [/国家广播电视总局|广电总局|\bnrta\b/i] },
  { id: "cac", name: "国家网信办", patterns: [/国家互联网信息办公室|国家网信办|中央网信办|\bcac\b/i] },
  { id: "nppa", name: "国家新闻出版署", patterns: [/国家新闻出版署|新闻出版署|\bnppa\b/i] },
  { id: "bytedance", name: "字节跳动 / 红果短剧", patterns: [/字节跳动|红果短剧|红果(?!树)|\bByteDance\b|抖音精选|番茄小说/i] },
  { id: "kuaishou", name: "快手", patterns: [/快手|\bKuaishou\b/i] },
  { id: "tencent", name: "腾讯", patterns: [/腾讯视频|企鹅影视|微信视频号|视频号|\bTencent\b|腾讯/i] },
  { id: "iqiyi", name: "爱奇艺", patterns: [/爱奇艺|\biQIYI\b|\bIqiyi\b/i] },
  { id: "youku", name: "优酷", patterns: [/优酷|\bYouku\b/i] },
  { id: "mango", name: "芒果TV", patterns: [/芒果超媒|芒果TV/i] },
  { id: "bilibili", name: "哔哩哔哩", patterns: [/哔哩哔哩|\bB站\b|\bBilibili\b/i] },
  { id: "xiaohongshu", name: "小红书", patterns: [/小红书/i] },
  { id: "yuewen", name: "阅文集团", patterns: [/阅文集团|阅文(?!化)/] },
  { id: "chineseall", name: "中文在线", patterns: [/中文在线/] },
  { id: "zhangyue", name: "掌阅", patterns: [/掌阅|\biReader\b/i] },
];

/** 这些域名上的文章，发布方就是对应的公司（托管平台如 GitHub、arXiv 不算）。 */
export const PUBLISHER_DOMAINS: ReadonlyArray<{ entityId: string; domains: readonly string[] }> = [
  { entityId: "nrta", domains: ["nrta.gov.cn"] },
  { entityId: "cac", domains: ["cac.gov.cn"] },
  { entityId: "nppa", domains: ["nppa.gov.cn"] },
  { entityId: "bytedance", domains: ["bytedance.com"] },
  { entityId: "kuaishou", domains: ["kuaishou.com"] },
  { entityId: "tencent", domains: ["tencent.com"] },
  { entityId: "iqiyi", domains: ["iqiyi.com"] },
  { entityId: "youku", domains: ["youku.com"] },
  { entityId: "mango", domains: ["mgtv.com"] },
  { entityId: "bilibili", domains: ["bilibili.com"] },
];

/** 原文里的这些写法也算提到了对应公司。 */
export const IDENTITY_CONTEXT_ALIASES: ReadonlyArray<{ entityId: string; pattern: RegExp }> = [
  { entityId: "bytedance", pattern: /抖音(?!化)/ },
];
