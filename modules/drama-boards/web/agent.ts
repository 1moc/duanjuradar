import type { AgentPart } from "@aihot/web/modules";
import { mcpToolName } from "@aihot/contracts/mcp";

const part: AgentPart = {
  tools: [
    {
      name: mcpToolName("get_boards"),
      does: "当前短剧榜单。红果四个热播榜有名次；抖音热剧榜、新剧榜有名次；推荐榜、专题榜、河马和西饭按来源顺序，不排名。缺了的数字不会写成 0。",
      ask: "红果热播榜现在有哪些剧？",
    },
  ],
  rssGroups: [
    {
      id: "agent-rss-boards",
      title: "短剧榜单",
      intro: "每个平台每个榜单每天一条，正文列出前 10 部。同一天再次抓取不会变成新条目，guid 按平台、榜单和数据日期。红果热播榜，以及抖音热剧榜、新剧榜，保留官方名次。抖音推荐榜、专题榜，以及河马、西饭按来源顺序，正文里会写明。读的是已发布快照，不是实时榜。",
      feeds: [
        {
          name: "短剧榜单",
          path: "/feed/boards.xml",
          desc: "每个平台每个榜单每天一条，正文是前 10 部。不排名的榜按来源顺序。",
        },
      ],
    },
  ],
  api: {
    group: "短剧榜单",
    rows: [
      ["/api/drama-boards/lists", "红果榜。board 默认 hot（热播榜），还可 real（真人剧）、ai、comic（漫剧）。保留官方名次。", "最快 1 分钟一次"],
      ["/api/drama-boards/lists?board=douyin", "抖音榜。list=hot 热剧榜（默认）、new 新剧榜、suggest 推荐榜、topic 专题榜（再加 topic=专题名）。热剧榜和新剧榜有官方名次；推荐榜和专题榜按来源顺序，不排名。", "最快 1 分钟一次"],
      ["/api/drama-boards/lists?board=hema", "河马公开栏目。col=栏目名，不传则是来源里的第一个栏目。按来源顺序，不排名。", "最快 1 分钟一次"],
      ["/api/drama-boards/lists?board=xifan", "西饭公开栏目。genre=题材，不传则是第一个题材。按来源顺序，不排名。", "最快 1 分钟一次"],
      ["/api/drama-boards/lists?board=lppdj", "绿泡泡分榜。list=hot 热榜（默认，再加 cycle=day|week|month 和 cat=0|1|2）、reputation 口碑榜、comic 漫剧榜、overall 总榜、newest 新剧榜、search 热搜榜。取已采集的最新一期第 1–30 名。热榜有本期热度时用热度原文；另外五个榜没有本期热度时展示历史最高热度，0 和空值不写成热度。有上一期才写名次变化。", "最快 1 分钟一次"],
    ],
  },
};

export default part;
