# 可选的浏览器回归检查

这些脚本从同一项目的 `_site/` 读取页面，在 Chromium 离线模式下检查交互，并将新截图写入 `qa/captures/`。Python 构建和预览网页独立于这套工具。

如需在新电脑上运行，先构建网站，再在本目录下使用支持 Playwright 1.59 的 Node.js（如 Node.js 22）执行以下命令。首次安装测试工具和浏览器需要联网。

```sh
npm install
npx playwright-core install chromium
npm test
```

`pages.cjs` 检查八个主页面、筛选、手机宽度与名次曲线。`journal.cjs` 检查期刊、归档和返回路径。`cast.cjs` 检查演员索引、角色、剧集详情和播放入口。部分断言绑定本包的 2026-11-20 样本，例如 47 期归档以及《王妈》的演员数量。有意更新样本时，可按新数据的实际结果更新相应断言。
