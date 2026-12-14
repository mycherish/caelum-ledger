# Caelum Ledger · iOS 原生开发前置条件评估

> **文档性质**：只读审计 + 方案评估。**本轮不开始 iOS 开发，不改数据层、不改代码**；仅新增本评估文档。
> **仓库**：`/Users/xuweidong/www/caelum/caelum-ledger`，分支 `main`，HEAD `18807f3`（C1–C3 已提交；领先 `origin/main` 4 个提交）。
> **工作区状态**：C1–C3 后仅剩 93 张截图与 `diagnostics/` 未入库；本轮新增/更新的 `design/` 文档尚未提交。本评估的代码基线对应 HEAD `18807f3`。
> **审计时间**：2026-12-14（Asia/Shanghai）。
> **证据口径**：每条结论标 `fact`（代码/产物可复核，附 `file:line`）或 `inference`（推断，附验证方法）。凡涉及 WKWebView / CloudKit / App Store 审核的具体行为，一律标 `inference` 并给出 POC 验证项，不把推断写成事实。
> **验证基线**：1.4 收尾轮已执行 `npm test`（18 文件 / **179 例**）、`npx vue-tsc -b`（0 错误）、`npm run build`（通过）；构建体积为当前产物实测。iOS / WKWebView / CloudKit 相关行为仍未真机验证，推断项均标 `inference`。

---

## 0. 结论速览

1. **架构分层基本合格，但只是「单例 + 对象字面量」，不是接口**（`fact`，`src/repositories/ledger.ts:5-23`）：8 个方法（其中 `saveCategory` 无调用方）、4 个视图 + 1 个备份服务在用；`src/services/backup.ts` 绕过仓储直接握 `db`（`src/services/backup.ts:139,146-152,165-166`），是唯一的结构性泄漏点。抽象成统一数据接口的成本低、收益高，且**不需要动 schema**。
2. **领域逻辑几乎没有浏览器 API 依赖**（`fact`）：`src/domain/money.ts` 与 `src/domain/date.ts` 是纯函数（仅 `Date` 与 `toLocaleString`），`src/domain/types.ts` 是纯类型；唯一的平台依赖是 `src/domain/id.ts:12-31` 的 `globalThis.crypto`（Web Crypto，secure context 相关）。
3. **浏览器耦合集中在「外壳层」**（`fact`）：`document`/`window`/`matchMedia`/`visualViewport`/`<dialog>.showModal()`/`Blob`+`URL.createObjectURL`/`getComputedStyle`，分布在 `src/App.vue`、`src/components/BottomSheet.vue`、`src/components/RecordSheet.vue`、`src/composables/useVisualViewport.ts`、`src/services/backup.ts:159-162`。这些恰好是「原生壳」本来就该接管的部分。
4. **备份/恢复是可直接复用的资产**（`fact`）：JSON 格式 + `schemaVersion` + 逐字段校验 + 跨表引用完整性校验（`src/services/backup.ts:86-126`），恢复走单事务 clear+bulkAdd（`:143-157`）。原生侧只需重写「序列化/文件落盘」与「事务载体」，**校验规则可 1:1 移植**。已知缺口：`createBackup` 的三次读不在同一事务里（`:139`），不是原子快照。
5. **PWA 离线能力配置完整且偏保守**（`fact`）：`registerType: prompt`、`injectRegister: null`、`navigateFallback: index.html`、11 条 precache（`vite.config.ts:9-23`、`dist/sw.js`）。但它**不可迁移进 WKWebView**：原生壳应把资源打进 App 包，Service Worker 只是 Web 形态的能力。
6. **不存在 Go 后端，也不存在任何网络 API**（`fact`，核实见 §7）：仓库无 `*.go`/`go.mod`/`Dockerfile`/`*.sql`；`src/` 内无 `fetch`/`axios`/`XMLHttpRequest`/`WebSocket`/`EventSource`；运行期依赖只有 `dexie`/`vue`/`vue-router`（`package.json:13-17`）。这对 iOS 是**优势**（无契约、无鉴权、无网络态要迁），也是**约束**（家庭同步必须从零引入 CloudKit 或新服务）。
7. **iCloud 适配度：主键与金额/日期类型友好，但「可同步」不等于「可共享」**（`fact` 部分 + `inference`）：主键是 UUID v4 字符串（`src/domain/id.ts:11-31`），金额是整数分（`src/domain/types.ts:5`），日期是本地 `YYYY-MM-DD`（`:7`），这三项到 SwiftData/CloudKit 是无损映射；缺口是**硬删除无 tombstone**（`src/repositories/ledger.ts:16`）、**`updatedAt` 无索引也无服务端时钟**（`src/repositories/db.ts:11-15`）、**Category 无 `updatedAt`**（`src/domain/types.ts:12-19`）、**`settings.value: unknown`**（`:20`）。
8. **家庭多设备共享缺一整层模型**（`fact`）：没有账本/成员/设备/权限/变更日志/软删除，仓储方法也没有「哪个账本」的参数（`src/repositories/ledger.ts:5-23`），DB 名与库结构都是单账本假设（`src/repositories/db.ts:10-15`）。要做家庭共享，必须新增表并给现有三张表加 `ledgerId` 等字段（additive 迁移，禁止清库，见 `AGENTS.md:14`）。
9. **路线推荐**（`inference`，理由见 §10）：**v1 走「Swift + WKWebView 壳」**（复用率最高、依赖最少、可控）；**若 12 个月内必须上 iCloud 家庭共享，则走「壳 + 原生数据层桥」（A+）**，而不是纯 SwiftUI 重写；**Capacitor 只在团队更愿意用 JS 生态插件、不想写 Swift 壳时作为 A 的等价替代**；**纯 SwiftUI 重写作为 3–5 年长期选项**，且应先迁数据层再迁 UI。
10. **本轮零代码动作**：不建 Xcode 工程、不加依赖、不改 `package.json`/`vite.config.ts`/任何 `src/` 文件、不改 Dexie schema；只新增本评估文档。落地顺序见 §12（阶段 0–5，每阶段有 gate）。

### 0.1 一句话结论

> **可以复用，但要先认可一个前提：现在的数据模型只支持「单用户 · 单设备 · 单账本」。原生壳是低成本起点（1–2 周 POC）；iCloud 家庭共享不是「接个 API」，而是「加一层本地变更日志 + 一层身份/权限模型」，应在原生壳验证通过后单独立项。**

### 0.2 启动条件盘点（2026-12-14）

| 类别 | 当前状态 |
|---|---|
| **已具备** | 1.4 代码已提交为 C1–C3（HEAD `18807f3`）；179 例 / tsc 0 / build 通过；领域逻辑可移植；备份 JSON 校验规则完整；无 Go 后端/网络 API；数据迁移路径（PWA 导出 JSON → 原生导入）已存在；A1/A2 已修复 |
| **仍缺少** | Phase 1.4 真机 T1–T9 逐项签字（PWA 仅环境级可用，Safari 未验证）；构建 hash 与已安装 PWA 版本未核对；基线 tag 未创建；Xcode / Apple Developer Program / Bundle ID / 真机未确认；POC 工程未创建；阶段 2 的 `LedgerStore` 接口化未做 |
| **第一阶段任务** | ① 冻结基线（打 tag）；② 建独立 WKWebView POC 工程；③ 关 SW、改 base、把 `dist/` 打进 bundle；④ 验证 P-1 IndexedDB 持久化、P-2 路由、P-5 crypto、P-6 dialog、P-7 日期 picker、P-8 键盘；⑤ 文件导入导出 + 备份恢复对账；⑥ 输出 POC 报告与 Go/No-Go |
| **预计工作量** | 1 名熟悉 Vue + Swift 的开发者约 **1–2 周**（不含商店审核、不含 iCloud 同步）；若做原生数据层桥（A+）另加 2–4 周 |
| **主要技术风险** | WKWebView IndexedDB 被系统回收/不随备份（P-9，最高）；App Store 4.2「纯 Web 包装」；WebKit 与 Safari 的键盘/日期/dialog 差异；base 与 404 深链在壳内失效；无 tag/环境导致结论不可复现 |

> 当前**不正式立项 POC，但不暂停技术准备**：Phase 1.4 部署后的真机验收与基线冻结仍是正式开发的前置条件；Swift + WKWebView 的技术调研、工程结构与 POC 方案设计可立即并行推进（§0.3）。

### 0.3 并行推进安排（2026-12-14 调整）

> 原则：Phase 1.4 的离线验收与真机签字推迟到正式部署后（见 [13-phase-1.4-final-closure-report.md](../phase-1.4/13-phase-1.4-final-closure-report.md) §14），但 iOS 技术准备**不因此无限期暂停**。

| 类别 | 事项 | 说明 |
|---|---|---|
| **可以提前进行**（不依赖 Phase 1.4 部署验收） | ① Swift + WKWebView 技术调研 | 加载本地 `dist/`、`WKScriptMessageHandler`、文件导入导出、键盘/视口资料收集 |
| | ② Xcode 工程结构设计 | 独立 POC 工程的 target、bundle resource、签名配置、目录结构草案 |
| | ③ 独立 POC 工程方案 | 不污染本仓库；Web 产物注入方式、P-1～P-13 的记录方法 |
| | ④ IndexedDB 持久化与备份策略研究 | P-1/P-9 实验设计、容器路径、低存储/重装/备份开关场景 |
| | ⑤ WKWebView 与 Vue3 集成方案 | base 相对路径、SW 条件化关闭、`<dialog>`/日期/键盘差异清单 |
| **正式开发前需要确认** | ① Phase 1.4 基线稳定 | 正式部署后 T1–T9 + 离线专项验收完成（不使用本地 HTTPS / 局域网 HTTP 结果替代），文档已提交并打 tag |
| | ② PWA 主要业务功能真机验收通过 | 至少 T9（增删改保存）与核心 T1–T8 无阻塞 FAIL |
| | ③ Xcode 与 Apple Developer 环境可用 | macOS + Xcode、Apple Developer Program、Bundle ID/签名、至少 1 台 iOS 18+ 真机 |
| | ④ iPhone 真机测试条件 | 可反复安装/卸载、可强杀进程、可开关飞行模式与 iCloud 备份 |

> 第一阶段仍以 **Swift + WKWebView 独立壳**为目标；不同时开展 CloudKit 家庭共享、原生数据层桥（A+）或本仓库代码改造。提前准备只产出调研笔记、工程草案与实验设计，**不创建 `ios/` 目录、不改 `package.json` / `vite.config.ts`**。

---

## 1. 审计方法与边界

| 项 | 内容 |
|---|---|
| 审计方式 | 只读：`read`、`grep`、`glob`、`git status/log/diff --stat`、读取已有 `dist/` 产物、实测体积与 gzip |
| 未执行 | Xcode 工程、`npm install`、任何 git 写操作；WKWebView / CloudKit / App Store 真机行为 |
| 测试基线 | **18 个测试文件 / 176 例全部通过**（`npm test`，2026-12-14，审计时基线）；A1/A2 回归补齐后为 **179 例**；`it(` 静态计数 176、`describe` 34（审计时） |
| 构建基线 | `npm run build` 通过：`dist/` 388 KB；JS 251,774 B / gzip 90.26 kB；CSS 50,919 B / gzip 9.65 kB；`sw.js` 1,580 B；`manifest.webmanifest` 481 B |
| 历史文档 | `design/phase-1.3/01-audit.md`、`design/phase-1.3/02-ios-compat.md`（Safari 能力矩阵）、`design/phase-1.3/07-security-plan.md`（迁移/事务）、`design/phase-1.4/*`（1.4 交付与真机待验项） |
| 结论标记 | `fact` = 代码或产物可复核；`inference` = 推断，必须附验证方法（POC 编号见 §11.4） |

> 与既有文档的关系：`design/phase-1.3/02-ios-compat.md` 回答的是「**Web 在 iOS Safari 里能做到什么**」；本文件回答的是「**换成原生 App 时，现有代码与数据模型还差什么**」。两者不重复：前者是渲染/交互兼容矩阵，后者是数据层与路线选择。

---

## 2. 项目结构与模块地图

### 2.1 目录与文件清单

| 层 | 文件 | 行数 | 职责 | 关键证据 |
|---|---|---|---|---|
| 入口 | `src/main.ts` | 29 | 还原 404 深链 → 建 Router → **先初始化 DB 再挂载** | `:12-13`、`:15`、`:26-29` |
| 入口 | `src/App.vue` | 151 | 应用壳：顶栏/滚动容器/TabBar/记账 Modal 宿主/SW 更新提示 | `:15`、`:18`、`:41-47`、`:53-65` |
| 路由 | `src/router/github-pages.ts` | 25 | GitHub Pages 的 `?/path` 还原为真实路径（纯函数） | `:11-25` |
| 领域 | `src/domain/types.ts` | 28 | `Transaction`/`Category`/`AppSettings`/`BackupFile` | `:2-28` |
| 领域 | `src/domain/money.ts` | 39 | 元↔分、金额键处理、格式化（整数分，无浮点存储） | `:1-39` |
| 领域 | `src/domain/date.ts` | 39 | 本地日历字符串、月份偏移、日期合法性 | `:1-39` |
| 领域 | `src/domain/id.ts` | 32 | UUID v4（`crypto.randomUUID` → `getRandomValues` 兜底） | `:11-31` |
| 领域 | `src/domain/categories.ts` | 11 | 8 个支出 + 5 个收入内置分类（固定 ID） | `:8-11` |
| 仓储 | `src/repositories/db.ts` | 23 | Dexie 库 `caelum-ledger` v1；单例 `db`；启动播种 | `:10`、`:11-15`、`:18`、`:20-23` |
| 仓储 | `src/repositories/ledger.ts` | 23 | 账单/分类/月度合计的 8 个方法 | `:5-23` |
| 服务 | `src/services/backup.ts` | 171 | JSON 备份校验/导出/恢复 + CSV 导出 + 浏览器下载 | `:86-171` |
| 视图 | `src/views/LedgerView.vue` | 232 | 账本首页：月份列表、合计、分组、空态、Toast | `:42-65`、`:79-86` |
| 视图 | `src/views/RecordView.vue` | 19 | `/record` 路由壳（薄），只做 `?id=` 与离场守卫 | `:10-14` |
| 组件 | `src/components/RecordSheet.vue` | 559 | 记账 Modal 全部业务：加载/校验/保存/删除/放弃确认 | `:127-155`、`:168-191`、`:207-219` |
| 视图 | `src/views/record-save.ts` | 73 | 保存/删除的纯流程（依赖注入 effects，可单测） | `:42-56`、`:59-73` |
| 视图 | `src/views/ledger-summary.ts` | 75 | 分组/日期标题/当天合计（纯函数） | `:14-75` |
| 视图 | `src/views/StatisticsView.vue` | 22 | 月度总支出/收入/结余 + 分类排行 | `:11-17` |
| 视图 | `src/views/SettingsView.vue` | 175 | 备份/恢复/CSV + 恢复确认对话框 | `:19-24`、`:26-69`、`:98-120` |
| 组件 | `src/components/*.vue`（10 个） | 2,267 | 顶栏、TabBar、月份胶囊、Hero 卡、日分组、行、数字键盘、表单、通用 Modal、记账 Modal | `BottomSheet.vue:100-119`、`RecordFormFields.vue:113-121` |
| 组合式 | `src/composables/useVisualViewport.ts` | 55 | iOS 软键盘检测（`visualViewport` + rAF 节流） | `:14-52` |
| 组合式 | `src/composables/useHeaderMonth.ts` | 43 | 壳与页面共享月份（provide/inject，不引 store） | `:25-43` |
| 样式 | `src/styles/*.css`（7 个） | — | tokens/layout/reset/typography/components | `layout.css:18-19`、`tokens.css:260-263` |
| 构建 | `vite.config.ts` | 24 | `base=/caelum-ledger/` + PWA 配置 | `:5`、`:9-23` |
| 构建 | `index.html` | 18 | viewport/theme-color/apple meta/图标 | `:5`、`:6`、`:11-14` |

> 注意 `src/components/`、`src/composables/`、`src/views/ledger-summary.ts`、`src/views/record-save.ts` 等属于**未提交的 Phase 1.4 工作区改动**（`??`/`M`）。它们已是当前实际运行代码，评估必须包含它们；但**任何后续 iOS 工作都应先把这批改动冻结并提交/打 tag**（见 §11.2）。

### 2.2 依赖方向（import 关系）

```
main.ts ──> App.vue ──> components/* ──> composables/* ──> domain/*
   │            │
   │            └──> vue-router / virtual:pwa-register/vue
   │
   └──> repositories/db (initializeDatabase)

views/* ──> repositories/ledger ──> repositories/db ──> dexie
   │                │
   │                └──> domain/date (isValidLocalDate)
   └──> services/backup ──> repositories/db (直接握 db，绕过仓储)

RecordSheet.vue ──> views/record-save (纯流程) ──> (effects 注入) ledgerRepository
```

`fact`：`src/` 内只有 `src/repositories/db.ts:1` 一处 `import Dexie from 'dexie'`。这条边界是干净的，问题不在「有没有隔离」，而在「隔离物是不是接口」。

### 2.3 启动链（决定原生壳必须复刻的时序）

1. `src/main.ts:12-13`：从 `window.location` 还原 404 深链（浏览器专属，原生壳可跳过）。
2. `src/main.ts:15`：`createWebHistory(import.meta.env.BASE_URL)` —— **依赖部署 base 的路径式路由**。
3. `src/main.ts:26`：`initializeDatabase()` 成功后才 `createApp().mount()`；失败走 `:27-29` 的兜底文案。
4. `src/repositories/db.ts:20-23`：若 `categories` 为空则播种 13 个内置分类，再 `db.open()`。
5. `src/App.vue:53-65`：注册 SW 并接管「页面可见时检查更新」。

> 原生壳的最小可运行契约 = 复刻 3、4（数据初始化）并跳过 1、2、5 的浏览器语义。`inference`：WKWebView 场景下第 2 步的 base 与 scheme 是最容易踩坑的一处（见 §11.4 P-2）。

---

## 3. 数据层隔离评估

### 3.1 现状：一个单例 + 一个对象字面量

- 数据库：`src/repositories/db.ts:5-18`，`class LedgerDatabase extends Dexie`，库名 `caelum-ledger`（`:10`），v1 三张表（`:11-15`），导出单例 `db`（`:18`）。
- 仓储：`src/repositories/ledger.ts:5-23`，`ledgerRepository = { ... }`（**对象字面量，没有 interface，也没有 class**）。
- 初始化：`initializeDatabase`（`src/repositories/db.ts:20-23`）在 `src/main.ts:8,26` 调用，**早于 UI 挂载**。

### 3.2 现有「接口」清单（8 个方法）

| # | 方法 | 签名（implied） | 语义要点 | 实现 | 调用方 | 测试 |
|---|---|---|---|---|---|---|
| 1 | `get` | `(id) => Promise<Transaction 或 undefined>` | 主键直取 | `db.transactions.get` | `RecordSheet.vue:133` | `ledger.test.ts:34` |
| 2 | `count` | `() => Promise<number>` | 全库条数（空账本判定） | `db.transactions.count` | `LedgerView.vue:49`、`SettingsView.vue:35` | `ledger.test.ts:44,51` |
| 3 | `list` | `(month?) => Promise<Transaction[]>` | 按月区间取，**按 date desc + createdAt desc 排序** | `where('date').between(month-01, month-31)` | `LedgerView.vue:46`、`StatisticsView.vue:14` | `ledger.test.ts:36-37` |
| 4 | `save` | `(item) => Promise<id>` | **二次校验**（金额安全整数>0、类型、分类非空、日期合法）+ `note.trim()` + upsert | `db.transactions.put` | `RecordSheet.vue:182` | `ledger.test.ts:31-33,60-64` |
| 5 | `remove` | `(id) => Promise<void>` | **硬删除**，无 tombstone | `db.transactions.delete` | `RecordSheet.vue:210` | `ledger.test.ts:48-53` |
| 6 | `categories` | `(type?) => Promise<Category[]>` | 带 type 时过滤 `isActive` 并按 `sortOrder` 排序；**不带 type 时原序返回（无排序）** | `where('type')...filter...sortBy` | `LedgerView.vue:47`、`RecordSheet.vue:131`、`StatisticsView.vue:14` | `ledger.test.ts:27-29` |
| 7 | `saveCategory` | `(item) => Promise<id>` | 分类 upsert；**全仓库无 UI 调用方（死代码）** | `db.categories.put` | 无 | 无 |
| 8 | `totals` | `(month) => Promise<{income,expense}>` | 又做一次整月区间扫描 + reduce（与 `list` 重复读） | 第二遍 `where('date').between` | `LedgerView.vue:48` | `ledger.test.ts:38` |

`fact`：调用点共 **11 处 / 4 个视图**（`LedgerView` 4、`RecordSheet` 4、`StatisticsView` 2、`SettingsView` 1），外加 `src/services/backup.ts` 的 **裸 `db` 调用 8 处**。

### 3.3 耦合点清单（8 条）

| # | 耦合点 | 位置 | 性质 | 对 iOS 的影响 | 抽象难度 |
|---|---|---|---|---|---|
| C1 | Dexie 类被直接 import | `src/repositories/db.ts:1` | 唯一的第三方存储依赖 | 原生实现必须提供等价 API 或替换该文件 | 低 |
| C2 | 单例 `db` 被服务层直接使用 | `src/services/backup.ts:139,146-152,165-166` | **架构泄漏**：备份绕开仓储 | 原生侧要重写备份 I/O，而不是复用接口 | 低（加 2 个仓储方法即可收回） |
| C3 | `initializeDatabase` 在挂载前调用 | `src/main.ts:8,26` | 启动时序耦合 | 原生壳启动必须复刻；失败态文案要保留 | 低 |
| C4 | Dexie 事务语义 | `src/services/backup.ts:146-153` | 三表原子替换 | SwiftData/GRDB 需自建等价事务；SQLite 天然支持 | 中 |
| C5 | 查询语义写在实现里（月份区间、排序、合计） | `src/repositories/ledger.ts:8,17,19-22` | 「SQL 式语义」藏在 JS 里 | 原生实现需逐条复刻，否则统计口径漂移 | 中（有测试兜底） |
| C6 | 测试直接 import `db` | `tests/unit/ledger.test.ts:1,3`、`tests/unit/backup.test.ts:1,3` | 测试绑定 `fake-indexeddb` | 原生侧无法复用这套测试宿主；需新 harness | 中 |
| C7 | 内置分类 ID 是语义常量 | `src/domain/categories.ts:8-11`（`expense-0`…`income-4`） | 全局固定 ID | 跨账本/跨家庭共享时可能与自定义分类冲突（需 `ledgerId` 作用域） | 低（现阶段） |
| C8 | `settings.value: unknown` | `src/domain/types.ts:20` | 无类型契约 | 无法直接 Codable / CloudKit 字段白名单 | 低（定义具体设置模型） |

### 3.4 建议的统一数据接口（本轮只出草案，不落地）

```ts
// src/repositories/types.ts（建议新增，本轮不写）
export interface LedgerStore {
  init(): Promise<void>                       // 对应 initializeDatabase
  get(id: string): Promise<Transaction | undefined>
  count(): Promise<number>
  list(month?: string): Promise<Transaction[]> // 语义：date desc, createdAt desc
  save(item: Transaction): Promise<void>       // 语义：二次校验 + note.trim
  remove(id: string): Promise<void>
  categories(type?: TransactionType): Promise<Category[]> // 带 type 时过滤 isActive 且按 sortOrder
  saveCategory(item: Category): Promise<void>
  totals(month: string): Promise<{ income: number; expense: number }>
  // 新增（把 backup.ts 的裸 db 收回来）：
  exportAll(): Promise<BackupFile>
  importAll(file: BackupFile): Promise<void>   // 语义：单事务全量替换
}
```

| 维度 | 现状 | 抽成接口后 |
|---|---|---|
| 实现数量 | 1（Dexie） | 1（Dexie），未来可加 `NativeBridgeStore` / `MemoryStore`（测试） |
| 改动面 | — | 新增 1 个类型文件、改 6 处 import、`backup.ts` 换 8 处裸调用 → 约 60–100 行，**schema 零变更** |
| 风险 | — | 低：行为由现有 179 个测试与 `ledger.test.ts` 的语义断言兜底 |
| 收益 | — | 为「原生存储桥 / 同步层 / 内存测试替身」提供唯一缝口；顺带修掉 C2 泄漏 |

### 3.5 结论

- `fact`：**Repository 已经能抽象为统一数据接口**——方法少、全是 Promise、UI 只依赖 8 个方法、没有组件直接碰 Dexie。
- `fact`：现在缺的只是「一个 `interface` 文件 + 把 `backup.ts` 的裸 `db` 收编」，不是重构。
- `inference`：抽接口应作为**阶段 2**（§12）的第一个动作，且在 Web 侧先做、零 schema 变更、零用户可见变化；做完再谈原生存储。

---

## 4. 记账领域逻辑对浏览器 API 的依赖（逐文件）

### 4.1 依赖总表

| 文件 | 用到的平台 API | 行 | 性质 | 可移植性 |
|---|---|---|---|---|
| `src/domain/types.ts` | 无（纯类型） | — | — | **A：可 1:1 抄** |
| `src/domain/money.ts` | `Number.isSafeInteger`、`String/toLocaleString('zh-CN')` | `:9-11`、`:38` | 标准 JS + ICU 本地化 | **A**（注意 `Intl` 数字格式，见 §4.3-3） |
| `src/domain/date.ts` | `new Date()`（隐式取系统本地时区） | `:1`、`:24`、`:33` | 宿主时区 | **A**（语义是「本地日历日」，与 iOS 的本地时区一致） |
| `src/domain/id.ts` | `globalThis.crypto`、`crypto.randomUUID()`、`crypto.getRandomValues()` | `:12`、`:14-21`、`:23-31` | **Web Crypto / secure context** | **B：需在目标 scheme 下验证**（见 §4.3-1） |
| `src/domain/categories.ts` | 无 | — | — | **A** |
| `src/repositories/db.ts` | **IndexedDB（经 Dexie）** | `:1`、`:10-15` | 浏览器持久化 | **C：原生存储替换** |
| `src/repositories/ledger.ts` | Dexie 查询 API（`where/between/filter/sortBy/put/delete`） | `:6-22` | 查询语义 | **C**（语义可移植，实现替换） |
| `src/services/backup.ts` | `new Date().toISOString()`；`URL.createObjectURL`、`Blob`、`document.createElement('a').click()`；CSV BOM（U+FEFF） | `:140`；`:159-162`；`:170` | 文件落盘/下载 | **校验逻辑 A；文件 I/O C** |
| `src/main.ts` | `window.location`、`window.history.replaceState`、`document.querySelector`、`import.meta.env.BASE_URL` | `:12-13`、`:15`、`:28` | 路由/启动 | **C**（原生壳重写启动） |
| `src/router/github-pages.ts` | 无（入参是 `{pathname,search,hash}` 纯对象） | `:11-25` | 纯函数 | **A**（原生壳可直接不用） |
| `src/App.vue` | `window.matchMedia`、`document.addEventListener('visibilitychange')`、`document.visibilityState`、`window.setTimeout/clearTimeout`、`scrollTo`、`virtual:pwa-register/vue` | `:30`、`:57-59`、`:71-80`、`:36`、`:45`、`:4,53` | 壳/动效/SW | **B**（SW 相关整段删除，其余可由原生壳提供） |
| `src/components/BottomSheet.vue` | `document.documentElement.classList`、`window.matchMedia`、`getComputedStyle(document.documentElement)`、`document.activeElement`、`HTMLDialogElement.showModal()/close()`、`document.contains/HTMLElement.focus`、`setTimeout` | `:78`、`:82`、`:88`、`:103`、`:107-116`、`:146-149`、`:159`、`:136` | 原生 `<dialog>` + 焦点管理 | **B**（`<dialog>` 需 iOS 15.4+，见 §4.3-4） |
| `src/components/RecordSheet.vue` | `document.activeElement`、`scrollIntoView` | `:278-279` | 软键盘联动 | **B** |
| `src/components/RecordFormFields.vue` | 原生 `input[type=date]`（系统日期轮盘）、原生 `input[type=text]` | `:113-121`、`:127-135` | 表单控件 | **B**（WKWebView 内需真机验证，见 §4.3-5） |
| `src/composables/useVisualViewport.ts` | `window.visualViewport`、`window.innerHeight`、`requestAnimationFrame/cancelAnimationFrame`、`orientationchange` | `:15-25`、`:32`、`:43-51` | 软键盘检测 | **B**（原生壳可改为原生键盘通知） |
| `src/components/keyboard-viewport.ts` | 无（纯计算） | `:16-25` | 纯函数 | **A** |
| `src/views/record-save.ts` | `Date.now()`（可注入 `now`） | `:46`、`:19` | 时间戳 | **A**（已有 `effects.now` 注入点） |
| `src/views/ledger-summary.ts` | `new Date(y,m,d)`、`localDate()` | `:16`、`:25`、`:20` | 日期计算 | **A** |
| `src/views/LedgerView.vue` | `window.setTimeout/clearTimeout`、`router` | `:91-99` | 交互 | **B** |
| `src/views/SettingsView.vue` | `window.addEventListener('keydown')`、`Teleport to body`、`<input type=file>` | `:75-76`、`:97-120`、`:85` | 文件选择/键盘 | **B–C**（文件选择在原生壳换成 UIDocumentPicker） |
| `src/styles/*.css` | `100dvh`、`env(safe-area-inset-*)`、`backdrop-filter`、`-webkit-*`、`prefers-color-scheme` | `layout.css:18-19`、`tokens.css:260-263`、`components.css:17-23` | 渲染层 | **B**（WKWebView 与 Safari 同引擎，风险低于原生重写） |

### 4.2 可移植性评级

| 级别 | 含义 | 文件 |
|---|---|---|
| **A** | 纯逻辑，可直接搬运/单测复用 | `domain/types.ts`、`domain/money.ts`、`domain/date.ts`、`domain/categories.ts`、`components/keyboard-viewport.ts`、`router/github-pages.ts`、`views/record-save.ts`、`views/ledger-summary.ts` |
| **B** | 依赖浏览器能力，但原生壳可提供等价物 | `domain/id.ts`、`App.vue`、`BottomSheet.vue`、`RecordSheet.vue`、`RecordFormFields.vue`、`composables/useVisualViewport.ts`、`styles/*` |
| **C** | 必须由原生层替换 | `repositories/db.ts`、`repositories/ledger.ts`（实现）、`services/backup.ts`（文件 I/O 部分）、`main.ts` |

`fact`：**领域规则（金额、日期、金额键、分组、保存流程）里没有 `window`/`document`/`localStorage`**；`grep` 结果中 `src/domain/` 命中的平台 API 只有 `Date` 与 `crypto`（`src/domain/date.ts:1`、`src/domain/id.ts:12`）。这是这套代码能上原生的最大本钱。

### 4.3 五个必须实测的点

1. **Web Crypto 与 secure context**（`fact` 代码 / `inference` 行为）：`src/domain/id.ts:14-21` 优先 `crypto.randomUUID()`，`:23` 兜底 `getRandomValues()`；两者在「非安全上下文」下的可用性不同（`randomUUID` 通常要求 secure context，`getRandomValues` 不要求）。WKWebView 的 origin 若为自定义 scheme（如 `capacitor://localhost`），是否被视为 secure context **必须实测**，不能假设。失败表现：新建账单报「无法生成账单 ID：当前环境缺少可靠的随机数源」（`:2`、`:23`）。→ POC 编号 P-5。
2. **`settings` 表实际是死的**（`fact`）：全仓库没有任何产品代码写 `settings`（仅 `src/services/backup.ts:139,149,152` 读写），也没有 UI 用 `localStorage`。也就是说**当前没有「设备级偏好」的持久化机制**；原生壳若要保留「降低透明度/主题」等偏好，需要新建设置模型（`src/domain/types.ts:20` 的 `unknown` 不可直接 Codable）。
3. **`Intl`/本地化**（`fact` 代码 / `inference` 风险）：`src/domain/money.ts:38` 用 `toLocaleString('zh-CN')`。WKWebView 与 JSC 的 ICU 行为一致，但**原生 Swift 侧要实现同一格式**时需注意 `¥` 与小数位；建议原生 UI 不复刻 Web 格式化，改用 `FormatStyle`，并在验收里比对两端口径。
4. **原生 `<dialog>`**（`fact` 代码 / `fact` 兼容性）：`BottomSheet.vue:107-116` 依赖 `showModal()`，无则退化为 `setAttribute('open')`。`<dialog>` 在 iOS Safari 15.4+ 可用（见 `design/phase-1.4/02-shell-report.md:87`）。→ 最小支持版本建议 **iOS 16+**（含 `100dvh`、`:has()` 的 15.4 门槛）。
5. **日期控件**（`fact` 代码 / `inference` 行为）：`RecordFormFields.vue:113-121` 把 `input[type=date]` 做成透明覆盖层（`:112-121`），靠系统日期轮盘。WKWebView 内是否仍弹原生轮盘、`max` 是否生效，**必须真机验证**；`design/phase-1.4/12-phase-1.4.4d-report.md:160` 已把该项列为真机待验。

---

## 5. 备份与恢复机制

### 5.1 导出格式

`fact`：`src/domain/types.ts:21-28` 定义 `BackupFile`；`src/services/backup.ts:5-6` 定义常量（`format = 'caelum-ledger-backup'`、`SCHEMA_VERSION = 1`）。

| 字段 | 类型 | 约束 | 证据 |
|---|---|---|---|
| `format` | 字符串常量 | 必须等于 `caelum-ledger-backup` | `backup.ts:5,88` |
| `schemaVersion` | 数字 | 必须等于 1（不兼容就拒绝，无迁移路径） | `backup.ts:6,89` |
| `exportedAt` | ISO 字符串 | 非空 | `backup.ts:94,140` |
| `transactions` | 数组 | 逐条校验，ID 唯一，`categoryId` 必须存在且类型一致 | `backup.ts:95,99-103,119-123` |
| `categories` | 数组 | 逐条校验，ID 唯一 | `backup.ts:96,105-111` |
| `settings` | 数组 | 逐条校验，`key` 唯一，`value` 只校验「存在」 | `backup.ts:97,113-117,76-84` |

单条账单校验（`backup.ts:44-59`）：`id` 非空字符串、`type ∈ {expense,income}`、`amount` 为 **安全整数且 > 0**、`categoryId` 非空、`date` 通过 `isValidLocalDate`、`note` 必须是字符串（**不限长**）、`createdAt`/`updatedAt` 为 **非负安全整数**。

单条分类校验（`backup.ts:61-74`）：`id/name/icon` 非空、`type` 合法、`sortOrder` 非负整数、`isActive` 布尔。

### 5.2 校验顺序与「先校验后写」

`fact`：`restoreBackup`（`backup.ts:143-157`）第一步就是 `validateBackup(data)`（`:144`），校验全部通过后才开写事务；写事务内 `clear` 三表后 `bulkAdd`（`:146-153`），任一步失败整体回滚并抛「恢复失败：数据库写入未完成，原账本已保留」（`:154-156`）。这满足 `AGENTS.md:13`「Validate imported backup data before opening a write transaction」。

### 5.3 原子性缺口

| 环节 | 现状 | 风险 | 证据 |
|---|---|---|---|
| 导出快照 | `Promise.all` 三次**独立读**（`transactions`/`categories`/`settings`），不在同一事务 | 导出期间若有并发写，可能得到「账单已新增但分类未更新」的非一致快照 | `backup.ts:139`；同结论见 `design/phase-1.3/01-audit.md:346` |
| 恢复 | 单事务 clear+bulkAdd | 好；但**没有恢复前自动快照**（1.3 审计的 P1 项） | `backup.ts:146-153` |
| 一致性校验 | 校验「文件内」引用完整性 | 只能保证文件自洽，不能保证跨设备增量同步的顺序 | `backup.ts:119-123` |
| 完整性 | **无 checksum / 无签名 / 无加密** | 文件被截断或篡改只能靠 JSON 解析失败发现；恢复是覆盖式，误选文件代价高 | `backup.ts:86-136` |

### 5.4 CSV

`fact`：`exportCsv`（`backup.ts:164-171`）按 `date` 升序导出，列 `日期/类型/金额(元)/分类/备注`，金额用 `(r.amount/100).toFixed(2)`（**仅展示，不参与存储**），带 U+FEFF BOM 与 CRLF，引号转义 `:168`。CSV 只出不进（`README.md:70`）。

### 5.5 原生层复用评估

| 部分 | 可否复用 | 说明 |
|---|---|---|
| 校验规则（`validateBackup` 全套） | **可 1:1 移植** | 纯函数、无 IO、171 行里约 120 行是校验；Swift 用 `Codable` + 手动校验复刻，或经 JS 桥复用同一份 TS |
| 格式（`BackupFile`） | **可直接复用** | JSON 结构简单，字段类型都能 `Codable`（除 `settings.value: unknown`） |
| 导出/恢复 I/O | **必须重写** | `URL.createObjectURL` + `<a download>`（`:159-162`）在 WKWebView 内不可靠/不可用作长期方案；原生用 `ShareLink`/`UIDocumentPickerViewController`/`FileManager` |
| 事务 | **必须重写** | Dexie 三表事务 → SQLite/`ModelContext` 事务；语义要一致（全量替换） |
| 备份文件位置 | **需新增** | 当前只走「下载到浏览器下载目录」；原生可写 App 容器 + iCloud Drive，这才是 iOS 的长期数据保全手段 |

### 5.6 为原生/同步需要补的 4 项（建议，不在本轮）

1. `createBackup` 收进单事务（与 `restoreBackup` 对称），保证导出快照一致。
2. 增加 `checksum`（如导出内容的 SHA-256）与 `appVersion`，恢复前校验完整性。
3. 增加「合并导入」路径（按 `id` upsert + 冲突标记），因为当前 `importAll` 是**全量替换**，无法用于多设备合并。
4. 把 `settings.value: unknown` 换成显式模型（主题、动效偏好等），否则原生偏好与备份无法互通。

---

## 6. PWA 离线能力

### 6.1 构建配置

| 配置 | 值 | 证据 | 影响 |
|---|---|---|---|
| `base` | `/caelum-ledger/` | `vite.config.ts:5` | 资源绝对路径；原生壳换 origin 时必须改 |
| `registerType` | `prompt` | `vite.config.ts:10` | 不静默刷新；更新由用户点「立即更新」（`App.vue:111-116`） |
| `injectRegister` | `null` | `vite.config.ts:11` | 不注入注册脚本，注册走 `App.vue:53` 的 `useRegisterSW` |
| `includeManifestIcons` | `false` | `vite.config.ts:12` | manifest 图标手写在 `:17-20` |
| `workbox.navigateFallback` | `index.html` | `vite.config.ts:22` | 深链回落；实测生成 `NavigationRoute(createHandlerBoundToURL(index.html))`（`dist/sw.js`） |
| `globPatterns` | `js,css,html,svg,png,ico,woff2` | `vite.config.ts:22` | 静态壳全量预缓存 |
| `cleanupOutdatedCaches` | `true` | `vite.config.ts:22` | 旧缓存清理 |
| runtime caching | **未配置** | 同上（无 `runtimeCaching`） | 数据本来就不走网络，无需运行时缓存 |

### 6.2 manifest

`fact`（`vite.config.ts:13-21`，产物 `dist/manifest.webmanifest` 481 B）：`name/short_name/description/theme_color/background_color/display:standalone/orientation:portrait/lang/start_url/scope/icons(192,512)`。

| 缺口 | 影响 | 证据 |
|---|---|---|
| 无 `id` | 多入口/改 start_url 时身份可能漂移 | `vite.config.ts:13-21` |
| 无 `purpose: maskable` | Android/部分启动器裁切不理想（iOS 影响小） | 同上 |
| 无 `screenshots` | 安装提示无预览（iOS 不展示） | 同上 |
| `theme_color` 只有浅色一份 | 深色下状态栏不跟随 | `index.html:6`（单条 meta） |
| 无 `apple-touch-startup-image` | iOS 独立模式启动白屏（已知限制） | 见 `design/phase-1.3/02-ios-compat.md` 6.4 项 |

### 6.3 Service Worker

`fact`：`dist/sw.js`（1,580 B）precache **11 条**：`index.html`、`404.html`、4 个图标、`logo-c.svg`、`workbox-window`、主 JS、主 CSS、`manifest.webmanifest`；随后 `cleanupOutdatedCaches()` + `NavigationRoute`。

- 更新策略：`App.vue:53-65` 注册；`:57-59` 在 `visibilitychange → visible` 时 `registration.update()`；`:67-85` 用户确认后 `updateServiceWorker(true)`，8 秒超时提示（`:71-75`）。
- `fact`：**没有调用 `navigator.storage.persist()`**（`grep -n navigator src/` 命中 **0 处**）。即「降低被系统清理的概率」这一步目前没做，属于 1.3 审计建议项（`design/phase-1.3/02-ios-compat.md` §8 第 4 条）。

### 6.4 iOS 侧已知事实（来自既有调研，不重复论证）

| 事项 | 结论 | 出处 |
|---|---|---|
| iOS 26+ 起「添加到主屏幕默认以 Web App 打开」 | manifest 不再是可安装性开关 | `design/phase-1.3/02-ios-compat.md:16`（结论 4） |
| ITP 7 天无交互清理对「主屏幕 Web App」有例外 | 仍不能当作保证，导出备份是最终手段 | 同上 `:202`（#45） |
| Background Sync 不支持 | 同步只能前台补跑 | 同上 `:205`（#48） |
| 触感不可用 | 只能用视觉反馈 | 同上 `:206`（#49） |

### 6.5 对原生路线的含义

1. **SW 与 manifest 基本作废**：原生壳把 `dist/` 打进 bundle，离线由「本地资源」保证，而不是 SW 缓存。`registerType/prompt` 那套更新流程换成 App Store 版本更新。
2. **`base` 必须可配置**：`/caelum-ledger/` 在 `file://`、`capacitor://localhost`、`app://` 下都不成立。改造点集中在 `vite.config.ts:5` 与 `src/main.ts:15`（另有 `public/404.html:19` 与 `src/router/github-pages.ts` 的路径假设，原生壳可整段不用）。
3. **存储风险从「ITP」换成「WebKit 数据存储」**：`inference`，WKWebView 的 website data 在 App 容器内，仍可能被系统在存储压力下回收；**必须验证**其是否随 iCloud/iTunes 备份、以及 App 卸载/重装后的命运。→ POC 编号 P-1、P-9。

---

## 7. 是否存在 Go 后端或网络 API（核实结论）

### 7.1 核实方法与证据

| 检查 | 命令/方式 | 结果 |
|---|---|---|
| Go 源码/模块 | `find` 排除 `node_modules`/`.git`/`dist` 查 `*.go`、`go.mod`、`go.sum` | **0 个** |
| 服务端脚手架 | 查 `Dockerfile`、`docker-compose*`、`*.sql`、`server.*`、`*.toml` | **0 个** |
| 运行时网络调用 | 在 `src/` 检索关键词：`fetch(`、`axios`、`XMLHttpRequest`、`WebSocket`、`EventSource`、`https://`、`/api/` | **仅命中 1 处**：`src/main.ts:15` 的 `import.meta.env.BASE_URL`（不是网络请求） |
| 运行期依赖 | `package.json:13-17` | `dexie`、`vue`、`vue-router`**（3 个）** |
| 部署形态 | `.github/workflows/deploy.yml:18-56` | 静态站点：`npm ci` → `npm test` → `npm run build` → 上传 `dist` → GitHub Pages；**无服务端进程** |
| 文档自述 | `README.md:62`、`AGENTS.md:4` | 「没有账号、后端、广告、分析 SDK 或主动网络数据上传」 |
| 原生工程痕迹 | 查 `ios/`、`android/`、`*.xcodeproj`、`*.entitlements`、`capacitor.config.*`、`apple-app-site-association` | **0 个** |

### 7.2 明确结论

> **`fact`：本仓库不存在 Go 后端，也不存在任何后端服务或运行期网络 API。它是一个纯静态、纯本地（IndexedDB）的 Vue 3 PWA。**

唯一的「服务端」是 GitHub Pages 的静态文件托管 + GitHub Actions 构建，与业务数据无关（且 `AGENTS.md:24` 明令禁止上传账单数据）。

### 7.3 对 iOS 路线的影响

| # | 影响 | 性质 |
|---|---|---|
| 1 | **没有接口要迁、没有鉴权要改、没有网络错误态要设计**：iOS 版天生就是离线应用，与现有产品定位一致 | 优势 |
| 2 | **家庭/多设备同步必须从零建**：没有既有后端可复用，只能在「CloudKit（Apple 生态）」与「自建服务（跨 Android/Web）」之间选 | 约束 |
| 3 | **`AGENTS.md:8`（IndexedDB 是唯一数据源、不要加云同步）是当前产品契约**：任何同步方案都意味着**正式修改这条约束**，需要产品负责人拍板，不能由实现顺手引入 | 流程 |
| 4 | **无账号体系**：家庭共享的成员身份只能来自 iCloud/Apple ID（CloudKit）或自建账号；隐私叙事也要跟着改（`README.md:61-66`） | 产品 |
| 5 | **App Store 审核风险相对低**：无内购、无账号、无用户生成内容外发；但「纯 Web 包装」会触碰 4.2 Minimum Functionality（`inference`，需核实当期条款） | 风险 |
| 6 | **CI 不含 macOS**：`deploy.yml:19` 是 `ubuntu-latest`，iOS 构建/归档需要新增 macOS runner 或本地 Xcode 归档 | 工程 |

---

## 8. iCloud 同步可扩展性

### 8.1 当前数据模型快照

`fact`（`src/repositories/db.ts:11-15`）：

```
// Dexie v1
transactions: 'id, type, categoryId, date, [date+type]'   // 主键 id
categories:   'id, type, sortOrder, isActive'             // 主键 id
settings:     'key'                                       // 主键 key（产品代码未使用）
```

| 表 | 主键 | 索引 | 字段（类型） |
|---|---|---|---|
| `transactions` | `id`（UUID v4 字符串） | `type`、`categoryId`、`date`、`[date+type]` | `id:string, type:expense 或 income, amount:number(int fen), categoryId:string, date:string(YYYY-MM-DD), note:string, createdAt:number(ms), updatedAt:number(ms)`（`src/domain/types.ts:2-11`） |
| `categories` | `id`（内置为 `expense-0`…`income-4`） | `type`、`sortOrder`、`isActive` | `id,name,type,icon,sortOrder,isActive`（**无时间戳**，`types.ts:12-19`） |
| `settings` | `key` | — | `key:string, value:unknown, updatedAt:number`（`types.ts:20`） |

### 8.2 逐项适配度

| 项 | 当前值 | CloudKit / SwiftData 映射 | 适配度 | 缺口与动作 |
|---|---|---|---|---|
| 主键 | UUID v4 字符串（`src/domain/id.ts:11-31`） | `CKRecord.ID(recordName:)` / `@Attribute(.unique) var id` | **好** | CloudKit 侧不能依赖唯一约束（SwiftData+CloudKit 不支持 `@Attribute(.unique)`，`inference` 待 POC 复核），需应用层去重 |
| 金额 | 整数分 `number`，>0，≤ 9 位元（`money.ts:1,9-11`）→ 上限 99,999,999,999 分 | `Int64` / `Int` | **好** | 安全整数范围内，`Int` 足够；禁止转 `Double` |
| 日期 | 本地 `YYYY-MM-DD` 字符串（`types.ts:7`、`date.ts:1-4`） | `String` 或 `DateComponents` | **好** | 若改 `Date` 会引入时区漂移；建议保持字符串 |
| 创建/更新时间 | `number`（`Date.now()` 毫秒） | `Date` / `Int64` | **中** | 客户端时钟不可信；同步需服务端 `modificationDate` 或 HLC；**`updatedAt` 无索引**（`db.ts:11-15`） |
| 删除 | `db.transactions.delete` **硬删除**（`ledger.ts:16`） | 无记录 → 无法传播删除 | **差（最大缺口）** | 必须加 `deletedAt` tombstone 或变更日志 |
| 分类时间戳 | 无 | 无法 LWW | **差** | `categories` 加 `updatedAt`（`types.ts:12-19` 缺失） |
| 设置值 | `unknown` | 无法 Codable / 字段白名单 | **差** | 定义具体设置模型（`types.ts:20`） |
| 账本作用域 | 无（单库单账本，`db.ts:10`） | 无 | **差（家庭共享前置）** | 见 §9 |
| 引用完整性 | `categoryId` 无外键；导入校验要求「同文件内」存在（`backup.ts:119-123`） | CloudKit 无外键 | **中** | 增量同步必须先分类后账单，或放宽校验为「允许暂时悬空」 |

### 8.3 冲突解决缺口

| 场景 | 现状 | 缺什么 | 建议 |
|---|---|---|---|
| 两设备同时改同一条 | `put` 无条件覆盖（`ledger.ts:14`），无版本比较 | 版本号/服务端时间戳/`serverRecordChanged` 处理 | 记录级 LWW + 字段级 `updatedAt`；CloudKit 侧捕获冲突后取服务端记录再重试 |
| 一设备删除、另一设备编辑 | 硬删除 + 覆盖写 → 记录可能「复活」 | tombstone 与「删除优先」规则 | 删除写 tombstone（`deletedAt`），编辑对 tombstone 静默丢弃并提示 |
| 分类重命名/停用 | `categories` 无 `updatedAt`，`saveCategory` 无 UI（`ledger.ts:18`，`design/phase-1.3/01-audit.md:132`） | 分类级时间戳 | 先补 `updatedAt`，再谈合并 |
| 备注文本并发编辑 | 无字段级合并 | 文本合并策略 | 不做自动合并：保留两份（冲突副本）或整条 LWW，并在 UI 提示 |
| 时钟漂移 | `createdAt/updatedAt` 取本机 `Date.now()`（`record-save.ts:46`） | 逻辑时钟 | 引入 `deviceId + 本地序号`（HLC 或 Lamport）作为次级比较 |
| 离线很久后合并 | 无变更日志，只能整库导入 | 增量（op-log / CKRecord 变更令牌） | 阶段 4 引入日志表，禁止用「整库替换」做同步（`backup.ts:146-153` 明确是全量替换） |

### 8.4 三条 iCloud 技术路线比较（`inference`，需 POC 验证）

| 方案 | 数据落点 | 单用户多设备 | 家庭共享 | 与现有模型距离 | 主要风险 |
|---|---|---|---|---|---|
| **SwiftData + CloudKit**（私有库自动同步） | 原生 SQLite | ✅ 系统托管 | ⚠️ 需 `CKShare` 共享库；SwiftData 的共享支持有限 | 需重写数据层（保留 UUID/整数分语义） | 属性必须可选/有默认值、唯一约束受限；冲突策略弱，需自建兜底 |
| **CloudKit `CKRecord` 手写同步** | 原生 + 本地缓存 | ✅ | ✅ `CKShare` 自定义 zone | 需自建 record 映射与合并逻辑 | 变更令牌/订阅/冲突重试都要自己写，工作量最大 |
| **iCloud Drive 文档同步**（JSON/SQLite 文件 + `NSFileCoordinator`） | 文件 | ✅（LWW） | ⚠️ 只适合「一人写」；多人并发易冲突 | 与现有 `BackupFile` 最接近，改造最小 | 并发写会整文件冲突；无记录级合并；家庭协作不适用 |

### 8.5 结论

- `fact`：**字段级类型是「可同步」的**（UUID、整数分、本地日期字符串），没有浮点、没有嵌套对象、没有二进制。
- `fact`：**记录级语义是「不可共享」的**——硬删除、无时间戳索引、无账本作用域、无变更日志。
- `inference`：**单用户多设备**通过「tombstone + `updatedAt` 索引 + 服务端时钟 + 记录级 LWW」可在一个阶段内达成；**家庭共享**必须新增 §9 的模型，不能靠现有三张表扩展硬撑。

---

## 9. 家庭多设备同步的数据模型缺口

### 9.1 缺口清单

| 能力 | 现状 | 缺口 | 影响 |
|---|---|---|---|
| 多账本 | 单库单账本，库名固定（`db.ts:10`） | 无 `ledgers` 表；无 `ledgerId` 字段 | 无法「家庭账本 + 个人账本」并存 |
| 成员 | 无用户概念 | 无 `members` 表、无身份 | 无法区分谁记的账、无法显示「由谁添加」 |
| 设备 | 无 | 无 `devices` 表、无 `deviceId` | 无法做 HLC/去重/在线状态/审计 |
| 共享与权限 | 无 | 无 `ledger_members`/角色（owner/editor/viewer） | 无法「只读成员」或「移除成员」 |
| 变更日志 | 无（`design/phase-1.3/01-audit.md:489-492` 记录「无 BroadcastChannel/liveQuery/版本号」） | 无 `changes`/`oplog` 表 | 无法增量同步、无法审计、无法回放 |
| 软删除 | 硬删除（`ledger.ts:16`） | 无 `deletedAt` | 删除不传播、无法回收站 |
| 冲突记录 | 无 | 无 `conflicts` 表 | 冲突只能静默覆盖 |
| 邀请/加入 | 无 | 无邀请状态机 | 家庭加入流程缺失 |
| 审计 | 无 | 无「谁在何时改了什么」 | 家庭共享场景信任成本高 |

### 9.2 目标 schema 草案（仅设计，不在本轮落地）

| 表 | 主键 | 关键字段 | 必要索引 |
|---|---|---|---|
| `ledgers` | `id` (uuid) | `name`、`ownerMemberId`、`createdAt`、`updatedAt`、`deletedAt?` | `[updatedAt]` |
| `members` | `id` (uuid) | `ledgerId`、`displayName`、`role: owner/editor/viewer`、`joinedAt`、`removedAt?` | `[ledgerId+role]` |
| `devices` | `id` (uuid) | `memberId`、`platform`、`lastSeenAt`、`appVersion` | `[memberId]` |
| `transactions` | `id` (uuid，沿用) | 现有字段 + `ledgerId`、`createdBy`、`updatedBy`、`deletedAt?`、`rev:int` | `[ledgerId+date]`、`[ledgerId+updatedAt]`、`[ledgerId+deletedAt]` |
| `categories` | `id` | 现有字段 + `ledgerId`、`updatedAt`、`deletedAt?` | `[ledgerId+type+sortOrder]` |
| `changes`（op-log） | `seq`（自增） | `ledgerId`、`entity`、`entityId`、`op: create/update/delete`、`payload`、`hlc`、`deviceId`、`appliedAt` | `[ledgerId+seq]`、`[entityId]` |
| `conflicts` | `id` | `entityId`、`localPayload`、`remotePayload`、`detectedAt`、`resolvedAt?` | `[entityId]` |
| `shares` | `id` | `ledgerId`、`ckShareRecordName?`、`invitedAt`、`acceptedAt?` | `[ledgerId]` |

迁移约束（来自 `AGENTS.md:14`「Preserve existing user data during schema upgrades. Never clear stores in migrations.」）：
1. **只加不删**：Dexie `version(2)` 新增表 + 给旧表加字段；v1 声明原样保留（升级链依赖它）。
2. 回填：`upgrade(tx => tx.table('transactions').toCollection().modify(...))`，`ledgerId` 默认 `'default'`，`deletedAt` 默认 `null`。
3. 新索引只能通过新版本添加；旧索引可保留（成本低）。
4. 备份格式必须同时升 `schemaVersion` 到 2，并提供 v1→v2 的读取兼容（当前代码对 `schemaVersion !== 1` 直接拒绝，`backup.ts:89`）。

### 9.3 权限模型

| 层 | 可实现性 | 说明 |
|---|---|---|
| CloudKit `CKShare` 角色（owner/private/public） | 系统提供 | 能表达「可编辑 / 只读」的粗粒度；公开链接分享语义更强 |
| 应用内角色（owner/editor/viewer） | 需自建 | 存在 `members.role`，**强制只能在客户端或自建后端**；纯客户端校验可被越权（`inference`） |
| 共享范围 | CloudKit 共享库（shared database） | 加入者通过邀请链接接受后才可见；需要处理「被移除后本地数据怎么办」 |

### 9.4 结论

> 家庭多设备同步不是「给现有表加几个字段」，而是**新增 5 张表 + 给 3 张旧表加作用域/时间戳/tombstone + 引入 op-log 与冲突表**。这是一个独立阶段（§12 阶段 4），应在原生壳与单用户多设备验证之后再启动。

---

## 10. 三条 iOS 路线比较与推荐

### 10.1 路线定义

| 代号 | 路线 | 形态 | 数据落点 |
|---|---|---|---|
| **A** | **Swift + WKWebView 壳** | Swift 容器加载打包进 bundle 的 `dist/`；原生负责文件导入导出、iCloud Drive 备份、生命周期、分享 | IndexedDB（WKWebView 内） |
| **B** | **Capacitor** | `@capacitor/ios` 容器 + 现有 Vue 应用；Filesystem/Share/Preferences 插件补原生能力 | IndexedDB（WKWebView 内），可换 SQLite 插件 |
| **C** | **纯 SwiftUI 重写** | 原生 UI + SwiftData/GRDB；Web 版继续维护或下线 | 原生 SQLite / CloudKit |
| **A+** | **壳 + 原生数据层桥**（推荐演进形态） | 保留 Vue UI；存储换成原生层，JS 通过 `LedgerStore` 适配器走 message handler | 原生 SQLite（+ 未来 CloudKit） |

### 10.2 主比较表

> 「包体积」「工作量」为**估算**（假设 1 名熟悉 Vue、能写 Swift 的开发者；不含设计改版）。「复用程度」按 `src/` 有效代码行（3,559 行）估算。

| 维度 | A：Swift + WKWebView | B：Capacitor | C：纯 SwiftUI |
|---|---|---|---|
| **复用现有 Vue3+Dexie 代码程度** | **约 95–100%**：UI/领域/仓储全部保留；改动为 base、SW 关闭、文件桥（约 200–400 行胶水） | **约 95–100%**：同上；差异是用插件代替手写 Swift | **约 0–5%**：只能复用设计 token（`src/styles/tokens.css`）与领域规则文档；`domain/*` 需用 Swift 重写 |
| **开发工作量（估）** | POC 1–2 周；可发布 v1 **3–5 周** | POC 1 周；v1 **2–4 周**（插件省事，框架适配另计） | **3–6 个月**（数据层 + 统计图 + 备份 + 测试 + 审核） |
| **包体积（估）** | **3–6 MB**（App 壳 + 0.4 MB Web 资源；WebKit 为系统框架不计入） | **4–8 MB**（+ Capacitor iOS 运行时） | **2–4 MB** |
| **离线能力** | **完整**：资源内置，无网络依赖；但依赖 WKWebView 存储不被回收（待验证 P-9） | **完整**：同 A | **完整且最可控**：SQLite + 原生文件 |
| **iCloud 接入难度** | **高**：数据在 IndexedDB 里，原生无法直接读；只能「导出 JSON → 原生写 iCloud」或另建原生数据层 | **高**：同 A（可用插件机制，但仍需自写同步逻辑） | **低**：SwiftData+CloudKit / `CKShare` 原生支持 |
| **主要风险** | ① App Store 4.2「纯 Web 包装」审核；② WKWebView 存储回收/备份策略；③ WebKit 键盘/日期/对话框行为差异；④ 长期双栈 | ① 第三方框架版本与生命周期；② 仍受 4.2 约束；③ 插件质量与原生权限配置 | ① 重写回归（179 个测试的语义要重建）；② 周期最长；③ 双端维护 |
| **对现有产品的冲击** | 最小（PWA 可继续发布） | 最小 | 最大（Web 版定位需重定） |
| **结论** | **v1 首选** | A 的等价替代（团队更偏 JS 时选它） | 长期选项，不先做 |

### 10.3 模块级复用明细

| 模块 | 行数 | A/B 是否原样复用 | C 需重写 | 备注 |
|---|---|---|---|---|
| `src/domain/*`（5 文件） | 149 | ✅ 全部复用 | ✅ 全部重写（规则可对照） | 纯逻辑，是「语义测试向量」的最佳来源 |
| `src/repositories/*`（2 文件） | 46 | ✅ A/B 复用；A+ 换成桥接实现 | ✅ 重写 | 8 个方法语义见 §3.2 |
| `src/services/backup.ts` | 171 | ⚠️ 校验复用；文件 I/O 换原生 | ✅ 重写（校验规则可移植） | 见 §5.5 |
| `src/views/*`（6 文件） | 596 | ✅ 复用 | ⚠️ 布局可参考，实现重写 | 视图层已与仓储解耦 |
| `src/components/*`（10 文件） | 2,267 | ✅ 复用 | ✅ 重写 | 原生组件需重新实现触感/动效 |
| `src/composables/*`（2 文件） | 98 | ✅ 复用（键盘检测可换原生通知） | ⚠️ 部分 | |
| `src/styles/*`（7 文件） | — | ✅ 复用 | ✅ 重写为 Swift 主题 | WKWebView 与 Safari 同引擎，样式风险最低 |
| `vite.config.ts` / `index.html` / `public/404.html` | — | ⚠️ 需改 base、去 404 逻辑、关 SW | ❌ 不需要 | `vite.config.ts:5`、`public/404.html:19` |

### 10.4 推荐

**第一档（当前可启动准备）**：**路线 A（Swift + WKWebView）做 POC**，目标不是上线，而是**用 1–2 周换掉所有未知**（P-1～P-9）。正式开工前需确认 §0.3 「正式开发前需要确认」四项。理由：
- `fact`：领域逻辑几乎无浏览器依赖（§4.2），WKWebView 与 Safari 同引擎，UI 复用率最高；
- `fact`：无后端、无鉴权（§7），壳内不需要任何网络逻辑；
- `fact`：备份格式与校验完整（§5），迁移路径已经存在（导出 JSON → 导入）；
- `inference`：Swift 壳比 Capacitor 少一层依赖，包更小、生命周期更可控；代价是要自己写文件桥（约 200–400 行）。

**第二档（按需）**：若 12 个月内**必须**上 iCloud 家庭共享，走 **A+**（壳 + 原生数据层桥）而不是 C：UI 与交互资产保留，数据层分阶段原生化（阶段 3–4），同步用 CloudKit。这样避免「为了同步而重写整个 UI」。

**第三档（长期）**：**C（纯 SwiftUI）** 只在「决定长期原生、且 UI 也要原生体验（触感、Widget、灵动岛、图表）」时启动；启动顺序必须是**先迁数据层与领域测试向量，再迁 UI**，否则会同时承受两套风险。

**不推荐**：先 C 后 A，或「为了同步现在就把数据层改成 CloudKit」——前者浪费已完成的 UI 资产，后者在单用户功能还没上架时引入最大复杂度。

### 10.5 决策阀门（Gate）

| 阀门 | 条件 | 若通过 | 若不通过 |
|---|---|---|---|
| G1 | P-1（持久化）、P-5（crypto）、P-6（dialog）、P-8（键盘）全过 | 继续 A 的 v1 | 先修 Web 侧 origin/scheme 或改走 C |
| G2 | 阶段 2 接口化完成、测试全绿、无行为变化 | 允许进入原生数据层设计 | 停在 Web 侧，不引入原生存储 |
| G3 | P-10（文件导入导出）、P-11（iCloud Drive 备份）通过 | v1 可 TestFlight | 仅保留本地，暂不做 iCloud 备份 |
| G4 | 单用户多设备同步通过（tombstone + 时间戳 + 冲突提示） | 启动家庭共享（§9） | 家庭共享推迟，不半成品上线 |

---

## 11. POC 前置条件 checklist

### 11.1 环境与账号

| # | 项 | 要求/建议 | 现状 |
|---|---|---|---|
| E1 | macOS + Xcode | 与目标 iOS SDK 匹配（建议 Xcode 26+ 以覆盖 iOS 26/27 真机） | 未知，需确认 |
| E2 | Apple Developer Program | 99 美元/年；真机调试 + TestFlight + CloudKit 容器都需要 | **未确认**，阻塞 P-11/P-12 |
| E3 | Bundle ID / 签名团队 | 建议 `com.<owner>.caelumledger`；与 PWA 域名无关 | 未创建 |
| E4 | 真机 | 至少 1 台 iOS 18+、1 台最新 iOS；模拟器不能替代 P-1/P-6/P-9 | 未知 |
| E5 | iCloud 容器（若走同步） | `iCloud.<bundleid>`；CKShare 需要 | 未创建 |
| E6 | App Store Connect 记录 | TestFlight 需要 | 未创建 |
| E7 | CI（可选） | iOS 构建需 macOS runner；现有 `deploy.yml:19` 仅 ubuntu | **缺口** |

### 11.2 代码与构建前置

| # | 项 | 说明 | 证据 |
|---|---|---|---|
| C1 | **冻结 Phase 1.4 工作区** | C1–C3 已提交（HEAD `18807f3`）；但 tag 未创建、本轮 3 份文档未提交；正式 POC 前需提交文档并打 tag，否则基线不可复现 | `git status`（2026-12-14 实测） |
| C2 | 基线三件套 | `npm ci && npm test && npm run build` 必须在本轮之外跑一次并记录结果 | `AGENTS.md:27` |
| C3 | base 策略 | 构建时用 `--base ./` 或自定义 origin；确认 `dist/index.html` 资源为相对路径 | `vite.config.ts:5`、`dist/index.html:16-18` |
| C4 | 关闭 PWA 注册 | 原生壳内 `useRegisterSW` 应条件化跳过（否则报错/无意义） | `src/App.vue:4,53-65` |
| C5 | 移除 404 深链逻辑 | 可选；不移除也不影响（`?/` 前缀不出现） | `src/main.ts:12-13`、`public/404.html` |
| C6 | 最低 iOS 版本 | 建议 **iOS 16+**（`<dialog>` 需 15.4+，`dvh`/`:has()` 同门槛） | `design/phase-1.4/02-shell-report.md:87` |
| C7 | 产物注入方式 | 建议把 `dist/` 作为 bundle resource（`WKWebView.loadFileURL` 或本地 HTTP server），二选一在 POC 中定 | `inference` |
| C8 | JS 错误可见 | 配置 `WKScriptMessageHandler` 或 Safari Web Inspector，否则线上问题不可观测 | `inference` |

### 11.3 数据迁移前置

| # | 项 | 做法 |
|---|---|---|
| D1 | 样本集 | 空账本 / 10 笔 / 1000 笔（跨年跨月、最大金额 999,999,999.99、100 字备注、含删除记录） |
| D2 | 迁移路径 | PWA「设置 → 备份账本」导出 JSON → 原生首启导入 → 用 CSV 对比条数/金额/日期 |
| D3 | 校验复用 | 原生导入必须走与 `validateBackup` 等价的校验（拒绝非法文件，不写库） |
| D4 | 双端并存策略 | 明确「迁移后 PWA 数据是否冻结」；否则会出现两份互相漂移的账本（R11） |

### 11.4 POC 验收项（P-1～P-13）

| 编号 | 验证内容 | 方法 | 通过标准 | 风险等级 |
|---|---|---|---|---|
| **P-1** | WKWebView 内 IndexedDB 持久化 | 写 100 笔 → 强杀进程 → 重启 → 读回；重复 10 次 | 数据 100% 保留；记录 App 容器内路径与体积 | 高 |
| **P-2** | base/路由可用 | 目标 scheme 下打开首页、`/record` Modal、`/statistics`、`/settings` | 无白屏、无 404 资源、Modal 正常 | 高 |
| **P-3** | 冷启动与包体积 | 秒表 + Xcode Organizer | 首屏可交互 ≤ 1.5 s（估）；包 ≤ 6 MB（估） | 中 |
| **P-4** | 相对路径构建 | `vite build --base ./` 产物在壳内加载 | 所有资源 200（本地），无绝对 `/caelum-ledger/` 残留 | 高 |
| **P-5** | `crypto` 可用性 | 循环 10,000 次 `createId()`；打印 `randomUUID`/`getRandomValues` 是否存在 | 100% 成功、无兜底报错 | 中 |
| **P-6** | 原生 `<dialog>` | 打开记账 Modal：焦点陷阱、Esc/遮罩关闭、软键盘下保存按钮可点 | 与 Safari 行为一致 | 高 |
| **P-7** | 日期控件 | 点日期区域唤起系统轮盘；选未来日期被 `max` 拦截 | 行为一致 | 中 |
| **P-8** | 键盘/视口 | `visualViewport` 数值合理；Modal 底边跟随键盘；滚动锁生效 | 无遮挡、无跳动 | 高 |
| **P-9** | WebKit 存储生命周期 | 卸载重装 App / 低存储 / iCloud 备份开关 三组实验 | 明确「会丢/不丢」，并写入产品风险说明 | **最高** |
| **P-10** | 文件导出/导入 | ShareLink 导出 JSON（中文 UTF-8）；DocumentPicker 导入并校验失败提示 | 1000 笔 < 2 s；非法文件不写库 | 高 |
| **P-11** | iCloud Drive 备份 | 导出到 ubiquity 容器；第二台设备可读取 | 可读、可恢复 | 中（需 E2/E5） |
| **P-12** | CloudKit 通路（可选） | 最小 CKRecord 写入 + `CKShare` 邀请 + 冲突错误码 | 仅验证通路，不做产品化 | 中（需 E2/E5） |
| **P-13** | 性能 | 1000 笔列表滚动、切月、统计页 | 滚动 ≥ 55 fps；切月 < 300 ms | 中 |

> P-1 与 P-9 是**决定路线是否成立**的两项；P-10/P-11 决定 v1 的「数据安全感」是否成立。P-12 只为阶段 4 探路。

### 11.5 CI / 发布缺口

| 项 | 现状 | 需要 |
|---|---|---|
| 构建平台 | `ubuntu-latest`（`.github/workflows/deploy.yml:19`） | `macos-*` runner 或本地归档 |
| 签名 | 无 | App Store Connect API Key + 证书/描述文件（不入库，走 Secrets） |
| 分发 | GitHub Pages | TestFlight / App Store |
| 测试 | `npm test`（`.github/workflows/deploy.yml:33-34`） | 原生壳另需 XCUITest 或手工矩阵（Web 层单测可继续复用） |

---

## 12. 阶段化路线

> 每个阶段都要「先有 gate 条件，再开工」；阶段 2 是**唯一**触及数据层的阶段，需单独批准。
> **2026-12-14 调整**：阶段 0 与阶段 1 之间可并行进行 §0.3 的「可以提前进行」事项；阶段 1 正式开工仍需 Phase 1.4 部署后验收完成（§0.3「正式开发前需要确认」）。

| 阶段 | 目标 | 允许改动 | 产出 | Gate |
|---|---|---|---|---|
| **阶段 0（本轮）** | 评估与决策 | **无代码改动**（只新增本评估文档） | 本文件 + 6 个决策点（§14.3） | 决策会通过 |
| **阶段 1（POC）** | 验证 WKWebView 壳的可行性 | 独立 POC 工程（不污染本仓库）；Web 侧仅允许「构建参数」级改动 | POC App + P-1～P-9 报告 | G1（§10.5） |
| **阶段 2（接口化）** | Repository 抽成 `LedgerStore`；备份收编 | `src/repositories/*`、`src/services/backup.ts` 调用点、新增类型文件；**零 schema 变更、零行为变化** | 接口 + 重构 + 全量测试 | G2 |
| **阶段 3（原生壳 v1）** | 可安装的 iOS App：本地数据 + 文件导入导出 + iCloud Drive 备份 | 新增 `ios/` 工程；Web 侧仅 base/壳相关改动 | TestFlight 版本 + P-10/P-11 报告 | G3 |
| **阶段 4（同步）** | 单用户多设备 → 家庭共享 | Dexie `version(2)`、op-log、tombstone、`ledgerId`、备份 `schemaVersion: 2`；CloudKit 或自建 | 同步版 + 冲突处理 + 迁移测试 | G4 |
| **阶段 5（可选）** | A+ 数据层原生化 / 或 C 重写 | 视决策 | 长期架构 | 单独评估 |

### 12.1 各阶段「禁止事项」

- 阶段 1 禁止：向本仓库提交 Xcode 工程、修改 `vite.config.ts` 的 base（除非单独分支）、改 schema。
- 阶段 2 禁止：改表结构、改备份字段、改金额/日期语义；必须纯行为等价重构。
- 阶段 3 禁止：在壳内直接接 CloudKit（数据仍在 IndexedDB 时没有意义）；禁止承诺「iCloud 同步」。
- 阶段 4 禁止：清库迁移、跳过 tombstone 直接 LWW（会丢删除）、把 `restoreBackup` 的全量替换当同步用。

---

## 13. 风险登记册

| ID | 风险 | 影响 | 概率 | 缓解 | 验证 |
|---|---|---|---|---|---|
| R1 | WKWebView 存储被系统回收或不随设备备份 | 数据丢失（P0） | 中 | 每次启动引导导出；iCloud Drive 自动快照；`navigator.storage.persist()` 在 Web 侧补 | P-9 |
| R2 | App Store 4.2「纯 Web 包装」拒审 | 上架失败 | 中 | 补原生能力（分享、文件、iCloud、Widget、快捷指令）；不要纯壳提交 | 预审/TestFlight |
| R3 | `crypto` 在目标 scheme 不可用 | 新建账单失败 | 低-中 | 已有兜底（`id.ts:23`）；必要时换 https scheme | P-5 |
| R4 | WebKit 对话框/日期/键盘行为差异 | 交互缺陷 | 高 | 真机矩阵验收；保留退化路径（`BottomSheet.vue:107-116`） | P-6/P-7/P-8 |
| R5 | 备份导出非原子、无校验和 | 恢复错误数据 | 中 | 阶段 2 把 `createBackup` 收进单事务；加 checksum | §5.3 |
| R6 | 家庭同步缺模型（无账本/成员/日志） | 需求无法交付 | 确定 | 单独立项（§9），先单用户多设备 | G4 |
| R7 | 客户端时钟漂移导致 LWW 错序 | 同步后数据错乱 | 高（同步后） | 服务端时间/CKRecord 时间 + HLC 次键 | 阶段 4 |
| R8 | 双端维护（Web + 原生） | 长期成本 | 高 | 共享领域测试向量（JSON 用例双向跑）；先 A 后 A+ 收敛 | 持续 |
| R9 | 文档未提交 + 基线 tag 未创建，基线漂移 | POC 结论不可复现 | 中 | 阶段 1 前提交文档并打 tag | C1 |
| R10 | CI 无 macOS 构建 | 发布靠手工 | 中 | 先本地归档；后续加 runner | §11.5 |
| R11 | PWA 与原生两份数据互相漂移 | 用户困惑/对账不平 | 中 | 迁移向导 + 迁移后冻结一端 + 明确提示 | D4 |
| R12 | 与 `AGENTS.md:8` 契约冲突（禁止云同步） | 流程违规 | 确定（一旦做同步） | 正式修订约束文档，取得产品负责人书面同意 | DEC-4 |

---

## 14. 评估轮明确不做的事

### 14.1 不做的清单

1. **不开始 iOS 开发**：不创建 Xcode 工程、不建 `ios/` 目录、不加 Capacitor、不改签名/证书。
2. **不改数据层**：不改 Dexie schema、不改任何表/索引/字段、不改备份格式与 `schemaVersion`、不改金额/日期语义。
3. **不改 Web 架构**：不改路由模式（仍 `createWebHistory`）、不改 base、不关 PWA。
4. **不引入依赖**：`package.json` 零改动。
5. **不改代码/数据层**：不 commit / push / tag / 分支，不删文件；评估轮只新增本评估文档，后续仅做文档状态更新。
6. **不宣称**：不把 WKWebView/CloudKit/审核相关推断写成既成事实；测试与构建结果见 §1（已实测，仅代表 Web 层）。

### 14.2 边界守卫（防止「顺手就改」）

| 诱惑 | 为什么现在不能做 | 正确时机 |
|---|---|---|
| 「先把 `ledgerId` 加上」 | 触发 schema v2 + 备份 v2 + 迁移测试，属阶段 4 | 阶段 4 |
| 「先把 base 改成 `./`」 | 影响 GitHub Pages 发布与 SW scope（`vite.config.ts:5`、`AGENTS.md:20-21`） | 阶段 1（独立分支） |
| 「先去掉 PWA 注册」 | 会让 Web 版失去更新提示（`App.vue:53-65`） | 阶段 1（条件化，不删除） |
| 「先接 CloudKit」 | 数据在 IndexedDB，原生拿不到；会变成两套数据源 | 阶段 4 |
| 「先抽接口就行」 | 抽接口属于阶段 2，需批准后单独提交 | 阶段 2 |

### 14.3 需要产品/技术负责人拍板的决策点

| ID | 决策 | 选项 | 建议 |
|---|---|---|---|
| DEC-1 | 原生路线 | A / B / A+ / C | **A 起步，A+ 为同步版形态** |
| DEC-2 | 最低 iOS 版本 | 16 / 17 / 18 | **16**（覆盖 `<dialog>`/`dvh` 门槛，兼顾装机量） |
| DEC-3 | iCloud 策略 | 仅备份（iCloud Drive）/ 同步（CloudKit）/ 暂不做 | **v1 仅备份；同步单独立项** |
| DEC-4 | 是否修改「不加云同步」约束 | 是 / 否 | 若做家庭共享则**必须**正式修订（`AGENTS.md:8`） |
| DEC-5 | 是否先做阶段 2 接口化 | 是 / 否 | **是**（零 schema、零行为变化，收益大） |
| DEC-6 | 分发形态 | App Store / TestFlight / 自用 | 视 R2 与目标用户 |

---

## 附录 A：证据索引（按文件）

### A.1 入口与路由

| 位置 | 事实 |
|---|---|
| `src/main.ts:8,26` | 先 `initializeDatabase()` 再挂载 |
| `src/main.ts:12-13` | 404 深链还原（`window.location/history`） |
| `src/main.ts:15` | `createWebHistory(import.meta.env.BASE_URL)` |
| `src/main.ts:16-25` | 4 条路由；`/record` 为 `/` 的 overlay 子路由 |
| `src/main.ts:27-29` | 初始化失败兜底文案（写 `document`） |
| `src/router/github-pages.ts:11-25` | 纯函数 `decodeGitHubPagesRedirect` |
| `src/App.vue:15` | `isBare = route.meta.overlay` |
| `src/App.vue:30` | `window.matchMedia(prefers-reduced-motion)` |
| `src/App.vue:41-47` | 页面切换复位滚动容器 |
| `src/App.vue:53-65` | `useRegisterSW` 注册 + `visibilitychange` 更新 |
| `src/App.vue:67-85` | 更新流程（8 s 超时） |

### A.2 领域

| 位置 | 事实 |
|---|---|
| `src/domain/types.ts:2-11` | `Transaction` 8 字段（含整数分、本地日期、双时间戳） |
| `src/domain/types.ts:12-19` | `Category`（无时间戳） |
| `src/domain/types.ts:20` | `AppSettings.value: unknown` |
| `src/domain/types.ts:21-28` | `BackupFile` 6 字段 |
| `src/domain/money.ts:1` | 金额正则 `^\d{1,9}(\.\d{0,2})?$` |
| `src/domain/money.ts:9-11` | 金额必须是安全整数且 > 0 |
| `src/domain/money.ts:38` | `toLocaleString('zh-CN')` |
| `src/domain/date.ts:1-4` | `localDate()` 取本地日历日 |
| `src/domain/date.ts:20-28` | 月份偏移（用 `Date` 归一化） |
| `src/domain/date.ts:30-35` | `isValidLocalDate` 回读校验 |
| `src/domain/id.ts:11-31` | UUID v4；`randomUUID` 优先、`getRandomValues` 兜底 |
| `src/domain/id.ts:2,23,29` | 缺少随机源的错误文案 |
| `src/domain/categories.ts:8-11` | 13 个内置分类（ID 固定） |

### A.3 数据层

| 位置 | 事实 |
|---|---|
| `src/repositories/db.ts:1` | 唯一 `import Dexie` |
| `src/repositories/db.ts:10` | 库名 `caelum-ledger` |
| `src/repositories/db.ts:11-15` | v1 三表 schema 与索引 |
| `src/repositories/db.ts:18` | 单例 `db` |
| `src/repositories/db.ts:20-23` | 分类播种 + `open()` |
| `src/repositories/ledger.ts:5-23` | 8 个仓储方法 |
| `src/repositories/ledger.ts:8` | 月份区间 + 排序语义 |
| `src/repositories/ledger.ts:9-15` | 保存前二次校验 |
| `src/repositories/ledger.ts:16` | **硬删除** |
| `src/repositories/ledger.ts:14` | `put` 无条件覆盖（无版本比较） |
| `src/repositories/ledger.ts:18` | `saveCategory` 无 UI 调用方 |
| `src/repositories/ledger.ts:19-22` | `totals` 二次扫描 |

### A.4 服务与视图

| 位置 | 事实 |
|---|---|
| `src/services/backup.ts:5-6` | `format` / `schemaVersion` 常量 |
| `src/services/backup.ts:44-84` | 三类记录逐字段校验 |
| `src/services/backup.ts:86-126` | `validateBackup`（含唯一性与跨表引用） |
| `src/services/backup.ts:128-136` | `parseBackupJson`（先解析后校验） |
| `src/services/backup.ts:138-141` | `createBackup`（**三次独立读，非事务**） |
| `src/services/backup.ts:143-157` | `restoreBackup`（先校验、单事务替换、失败回滚） |
| `src/services/backup.ts:159-162` | `URL.createObjectURL` + `<a download>` |
| `src/services/backup.ts:164-171` | CSV（BOM + CRLF + 引号转义） |
| `src/views/record-save.ts:42-56` | 保存流程（effects 注入，`Date.now()` 可替换） |
| `src/views/record-save.ts:59-73` | 删除流程 |
| `src/components/RecordSheet.vue:127-155` | 加载/回填/快照 |
| `src/components/RecordSheet.vue:168-191` | 保存 |
| `src/components/RecordSheet.vue:207-219` | 删除 |
| `src/components/RecordSheet.vue:273-282` | 键盘弹出时 `document.activeElement.scrollIntoView` |
| `src/views/LedgerView.vue:45-50` | 4 个仓储调用并发 |
| `src/views/LedgerView.vue:79-86` | 从 `/record` 返回时重载 |
| `src/views/StatisticsView.vue:11-17` | 统计口径（前端 reduce） |
| `src/views/SettingsView.vue:19-24` | 备份下载 |
| `src/views/SettingsView.vue:26-69` | 恢复（解析 → 确认 → 写入） |
| `src/views/SettingsView.vue:75-76` | `window.addEventListener('keydown')` |
| `src/views/SettingsView.vue:97-120` | `Teleport to body` 的恢复确认框 |

### A.5 组件、组合式、样式

| 位置 | 事实 |
|---|---|
| `src/components/BottomSheet.vue:78` | 滚动锁写 `document.documentElement.classList` |
| `src/components/BottomSheet.vue:82,88` | `matchMedia` / `getComputedStyle` |
| `src/components/BottomSheet.vue:100-119` | `showModal()` + 退化路径 |
| `src/components/BottomSheet.vue:136-141` | 退场定时器 |
| `src/components/BottomSheet.vue:154-162` | 焦点归还 |
| `src/components/RecordFormFields.vue:33` | `maxDate = localDate()` |
| `src/components/RecordFormFields.vue:112-121` | 可见文本 + 透明原生 `input[type=date]` |
| `src/composables/useVisualViewport.ts:15-28` | `window.visualViewport` 读键盘高度 |
| `src/composables/useVisualViewport.ts:32-36` | rAF 节流 |
| `src/components/keyboard-viewport.ts:16-25` | 纯函数（阈值 100） |
| `src/styles/layout.css:18-19` | `100vh` 兜底 + `100dvh` |
| `src/styles/tokens.css:260-263` | `env(safe-area-inset-*)` |
| `src/styles/tokens.css:309-330` | `@supports not (backdrop-filter)` 降级 |

### A.6 构建、PWA、部署

| 位置 | 事实 |
|---|---|
| `package.json:6-12` | 4 个脚本（dev/build/preview/test） |
| `package.json:13-17` | 运行期只有 3 个依赖 |
| `package.json:18-29` | 构建/测试工具链（含 `fake-indexeddb`、`vite-plugin-pwa`） |
| `vite.config.ts:5` | `base = '/caelum-ledger/'` |
| `vite.config.ts:9-23` | PWA 插件配置（prompt / 无注入注册 / manifest / workbox） |
| `vite.config.ts:22` | `navigateFallback`、`globPatterns`、`cleanupOutdatedCaches` |
| `index.html:5` | `viewport-fit=cover` |
| `index.html:6` | 单条 `theme-color`（无深色变体） |
| `index.html:11-14` | `apple-touch-icon` + 3 条 `apple-mobile-web-app-*` |
| `public/404.html:19` | 硬编码 `base = '/caelum-ledger/'` |
| `.github/workflows/deploy.yml:19` | `ubuntu-latest` |
| `.github/workflows/deploy.yml:31-45` | `npm ci` → `npm test` → `npm run build` → Pages |
| `tsconfig.app.json` | `target ES2022`、`lib ES2022+DOM`、`strict` |
| `node_modules/vite/dist/node/constants.js:57-63` | Vite 默认构建目标 `es2020/edge88/firefox78/chrome87/safari14`（`vite.config.ts` 未覆盖） |

### A.7 既有设计/审计文档

| 位置 | 用途 |
|---|---|
| `design/phase-1.3/01-audit.md:13,111-120,346,489-492` | 功能闭环、校验/异常、导出非原子、无同步基础设施 |
| `design/phase-1.3/02-ios-compat.md:16,202,205-206` | iOS PWA 事实基线（安装策略/存储/后台同步/触感） |
| `design/phase-1.3/07-security-plan.md:1122-1227` | schema 升级/回滚/迁移约束（阶段 4 必读） |
| `design/phase-1.4/02-shell-report.md:87` | `<dialog>` iOS 15.4+ 等兼容口径 |
| `design/phase-1.4/09-phase-1.4.4b-diagnosis.md:15-17` | iOS 真机数据尚未采集（headless ≠ 真机） |
| `design/phase-1.4/12-phase-1.4.4d-report.md:160` | 日期控件真机待验项 |
| `AGENTS.md:4-8,11-16,19-24` | 产品/工程/部署约束（含「不加云同步」） |
| `README.md:61-66,68-75` | 数据与隐私、当前已知限制 |

---

## 附录 B：术语与口径

| 术语 | 含义 |
|---|---|
| **A / B / C / A+** | 见 §10.1 的四条路线 |
| **LedgerStore** | 建议的统一数据接口（§3.4），当前尚未存在 |
| **tombstone** | 软删除标记（如 `deletedAt`），用于把删除同步给其它设备 |
| **op-log** | 变更日志表，记录每次 create/update/delete，支持增量同步与审计 |
| **LWW** | Last-Writer-Wins，按时间戳取最后一次写入 |
| **HLC** | Hybrid Logical Clock，本地逻辑时钟 + 物理时钟，缓解客户端时钟漂移 |
| **CKShare** | CloudKit 的共享机制，用于家庭/多人共享同一份数据 |
| **POC** | 概念验证，本文件指 §11.4 的 13 项验收 |
| **fact / inference** | 本文件的证据标注：可复现代码事实 / 推断（附验证方法） |

## 附录 C：统计

| 项 | 数量 |
|---|---|
| 正文章节 | 14 节 + 3 个附录 |
| 表格 | 约 40 张 |
| 引用文件（仓库内） | 约 45 个 |
| POC 验收项 | 13 项（P-1～P-13） |
| 风险项 | 12 项（R1～R12） |
| 决策点 | 6 项（DEC-1～DEC-6） |
| 阶段 | 6 个（0～5） |
| 标注为 inference 的关键结论 | WKWebView 存储行为、CloudKit/SwiftData 约束、App Store 4.2、Capacitor 对 secure context 的影响、包体积与工作量估算 |

---

## 附：本文件写入声明

- 写入范围：`design/ios/00-ios-readiness-assessment.md`（本文件）；未修改代码、数据层与构建配置。
- 仓库状态：未执行 `git add/commit/push`；未删除任何文件；`npm test` / `npx vue-tsc -b` / `npm run build` 已由 1.4 收尾轮执行（结果见 §1）。
- 可作为 `design/ios/00-ios-readiness-assessment.md` 的基础稿；落地时建议同时补 `design/ios/01-poc-plan.md` 与 `design/ios/02-sync-model.md`。
