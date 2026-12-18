# Caelum Ledger · 云岫账本

极简、离线优先的个人记账 PWA。当前为 v0.1.0。

## 正式地址

部署为 GitHub Pages 项目站点：

https://mycherish.github.io/caelum-ledger/

项目站点位于子路径 `/caelum-ledger/`，Vite、Vue Router、PWA manifest 和 Service Worker 都按这个路径配置。

## 环境要求

- Node.js 20.19+ 或 22.12+
- npm

## 本地运行

```bash
npm install
npm run dev
```

打开：

```text
http://localhost:5173/caelum-ledger/
```

开发服务器会监听 `0.0.0.0`，可在同一局域网手机浏览器访问 Mac 的局域网 IP 加端口。注意：HTTP 局域网地址不是安全上下文，Service Worker、PWA 安装和离线能力不能在该地址下完成最终验收。

## 测试与构建

```bash
npm test
npm run build
npm run preview
```

本地 preview 地址：

```text
http://localhost:4173/caelum-ledger/
```

## 部署

部署到独立仓库 `mycherish/caelum-ledger`，不修改 `mycherish.github.io` 博客仓库。

- GitHub Pages Source：`GitHub Actions`
- 工作流：`.github/workflows/deploy.yml`
- 触发：`main` 分支 push 或手动 `workflow_dispatch`
- 流程：`npm ci` → `npm test` → `npm run build` → 上传 Pages artifact → 部署
- 站点使用 Vite `base: '/caelum-ledger/'`；Service Worker scope 限制为 `/caelum-ledger/`

GitHub Pages 没有服务器端 SPA rewrite，直接访问 `/caelum-ledger/record` 等深层路径时由 `public/404.html` 恢复路由，再交给 Vue Router 处理。首次访问仍需要联网加载应用壳。

## 生日彩蛋与本地视频

- 生日封面只在四个条件同时满足时自动显示：北京时间是正式日期 `2026-12-17`；当前设备本地保存的生日视频读回有效（非空 Blob、大小一致，且能读取出字节）；当天尚未自动展示过；当前是前台可见的正常账本首页（不是设置、管理页、记账页或统计页）。没有视频、视频读取失败或不在首页时不会弹封面，也不会消耗当天展示机会；只有真正打开封面时才写入当天的本地已展示标记。它只在界面层展示，不写入账本数据，也不影响 Service Worker 更新流程。
- 在「设置 → 生日彩蛋管理」导入视频后，保存完成会读回 Blob 并再次探测视频元数据（宽高与时长）；该步骤不保证整段视频解码。读回或探测失败时，会恢复原有视频（首次导入则移除本次写入的失败记录），不算导入成功。校验通过即可点「完成准备，下次打开时展示」——返回账本当前不会弹出，也不写展示标记，等下次重新打开或从后台回到前台时再检查并展示。不点该按钮时，条件满足后回到账本首页会正常自动展示一次。关闭封面后当天不再自动弹出，账本页右上角保留「今天的礼物」入口，当日内可手动重看。已展示后即使删除本地视频或视频读取失败，入口仍保留，点开后提示视频暂不可用，可直接查看纪念卡或退出；未展示且没有有效视频时不会出现该入口。
- 北京时间 `2026-12-17` 之后（从 12-18 起），账本页右上角保留常驻「生日贺卡」入口，可随时手动打开同一段短片与纪念卡；不依赖当天是否展示过，也不要求本地视频仍然存在（视频缺失或读取失败时按原有降级提示，可直接看纪念卡）。生日过后不会自动弹出，也不会补写 12-17 的已展示标记。当前只有这一张贺卡，按年度记录每一次生日贺卡尚未实现。
- 从封面点「拆开礼物」会进入独立的全屏短片放映：横竖屏视频都在系统安全区内按原比例完整显示（contain），横屏保留暖色氛围背景。播放中只留底部细金色进度线；轻点画面暂停，暂停或系统阻止自动播放时才显示标题、退出、播放键、进度、时间与静音，播放中不显示退出入口以免误触。播放结束后先柔和淡出约 760ms，再进入纪念卡；点「收下这份礼物」回到账本。点开后若视频在本机已不可读或播放失败，不出现任何管理入口，可直接查看纪念卡或退出。播放不调用原生 video 全屏并保留 `playsinline`；PWA manifest 声明 `standalone`，并通过 `display_override` 优先尝试 `fullscreen`、不支持时回退 `standalone`，同时保留系统安全区适配。
- 生日日期集中在 `src/domain/birthday.ts` 的 `BIRTHDAY_DATE`，一律按北京时间（Asia/Shanghai）判断；当前为正式日期 `2026-12-17`。
- 生日视频的导入、预览、替换和删除只在「设置 → 生日彩蛋管理」中完成，该管理面板同时显示本地存储状态。它是独立的素材准备流程；生日封面、放映器和纪念卡不出现任何管理入口、素材操作或文件名等素材信息。视频 Blob 和元数据保存在当前设备 origin 的 IndexedDB（`caelum-ledger` 数据库的 `birthdayVideos` 表，Dexie v2），不会进入账本记录、JSON 备份、Git 仓库、构建产物或 Service Worker precache，也不会上传。正常情况保存 Blob；若 Safari 的 IndexedDB 拒绝写入相册选出的 Blob（UnknownError），就在同一张表回退保存原始字节，读取时还原为 Blob，播放与删除行为不变。
- 删除照片图库中的原片不影响 PWA 内已导入的副本；但在「生日彩蛋管理」删除本地视频、清理浏览器网站数据、卸载 PWA 或更换 origin/设备后需要重新导入。生日视频目前不随 JSON 备份恢复。
- 仅开发环境（`npm run dev`）：「设置 → 开发测试 → 生日彩蛋测试」会重置当天展示标记并直接打开完整流程，不需要修改正式日期；生产构建中没有该入口。
- 生日纪念卡使用 `src/assets/birthday/family.jpg` 展示一家三口的真实合照。它是从本机 `视频素材/全家福.jpeg` 生成的 1200×1600 等比缩放副本（已去除 EXIF/GPS 等元数据），Vite 会将其作为带哈希的公开静态资源随应用构建，并纳入 Service Worker 预缓存；原片仍留在本地素材目录且被 Git 忽略。照片一旦提交并推送部署，即可被访问站点的人获取，不应当作私密照片。
- 自动化验证覆盖 Chrome/headless Chrome 端到端流程与 happy-dom/fake-indexeddb 单元测试；iPhone Safari 与主屏幕 PWA 仍需真机验收（包括完整播放、本地持久化与断网重开），不能由上述自动化结果替代。

## 数据与隐私

- 账单数据保存在当前浏览器 origin 的 IndexedDB 中。
- 生日视频也仅保存在该 origin 的 IndexedDB 中；它不包含在 JSON 备份里，清除网站数据会一并删除。
- 没有账号、后端、广告、分析 SDK 或主动网络数据上传。
- 清除网站数据、卸载/清理浏览器数据可能导致本地数据丢失；请定期导出 JSON 备份。
- JSON 恢复会替换当前账本数据，请先备份现有数据。
- **IndexedDB 按 origin 隔离**：从局域网开发地址迁移到 GitHub Pages 时，不会自动迁移数据。请先在旧地址导出 JSON，再在新地址导入。
- 不要把 JSON 备份、IndexedDB 数据或用户账单提交到 GitHub。

## 当前已知限制

- CSV 目前只支持导出，暂不支持导入。
- 多设备同步、账号体系和云端同步尚未提供。
- AI 记账尚未评估和实现。
- 首次安装/首次加载需要网络；之后的应用壳可在离线时打开。
- Safari/iOS 的浏览器存储仍可能被用户清理或因设备存储压力删除，JSON 备份仍是最终恢复手段。
- 生日视频体积较大，不包含在 JSON 备份中；更换 origin、清除网站数据或重装后需重新从照片图库导入。
- PWA 更新由“新版本已准备就绪”提示和用户确认完成，不会静默强制刷新。
