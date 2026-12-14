# 08 · 开发与验收计划（Phase 1.4 施工图）

> **状态**：设计定稿后的施工输入，等待开工授权。
> **方向**：B · 悬浮材质（用户已确认）。
> **基线**：`main` @ `a5e3cac`；7 个测试文件 / 52 个用例通过（2026-12-13 本机复核，见附录 C）；`design/phase-1.3/` 目前为 **untracked**。
> **本轮边界**：本轮**只新增本文件**，不改 `src/`、`public/`、`index.html`、`vite.config.ts`、`package.json`、`tests/` 或任何其他 design 文件；不安装依赖、不 commit / push / 部署、不改 IndexedDB schema。
> **口径**：文中「现状」一律给 `file:line` 证据；「目标态 / 新增」一律显式标注，**不代表已实现**。
> **配套文档**：[tokens.css](tokens.css)（唯一事实来源）、[00-brief.md](00-brief.md)、[01-audit.md](01-audit.md)、[02-ios-compat.md](02-ios-compat.md)、[03-directions.md](03-directions.md)、[directions.html](directions.html)；组件契约以 [05-components.md](05-components.md) 为准（本文件 §3.3 已按 05 作者确认的命名与 props/emits 对齐），页面细则以 [06-pages.md](06-pages.md) 为准，数据安全方案以 [07-security-plan.md](07-security-plan.md) 为准。

---

## 0. 给执行者的 5 分钟说明

### 0.1 这份文档怎么用

1. 先读 §1（现状事实）与 §2（目标架构决策），不要跳过：B 方向有两个**架构级决定**（记账页是 Sheet、样式重分层）会决定后面所有文件怎么改。
2. 按 §4 的 **1.4.0 → 1.4.7** 顺序做，每个子阶段都有可勾选验收项；**上一阶段的验收项全绿才进入下一阶段**。
3. 每个文件改什么、要不要改，查 §3 的映射表；不要动表里标「不动」的文件。
4. 真机验收按 §7 的 AC 矩阵逐条打勾；测试按 §6 补。
5. 遇到 §10 的待决项先停下来找产品/设计拍板，不要自行发明。

### 0.2 四条硬规则

| # | 规则 | 反例（禁止） |
|---|------|--------------|
| H1 | **所有视觉数值必须来自 `src/styles/tokens.css`**；tokens 没有的数值先补 token（走 §10 D-06 流程），不得在组件里写死 | `.hero { border-radius: 26px }` |
| H2 | **模糊只允许出现在：悬浮导航 + 两个顶部胶囊（05 §1.1 白名单，全站仅 3 处）**；Sheet、正文卡、主卡、遮罩、Toast/横幅一律不模糊 | 给 HeroCard 加 `backdrop-filter`；给 scrim 加 blur；给 Toast/Banner 加玻璃 |
| H3 | **数据安全 P1 与 UI 重构分包**，不许出现在同一个 PR / 同一次发布 | 「顺手把恢复安全备份加进页面重写 PR」 |
| H4 | **原型（directions.html）只作布局参考，数值以 tokens.css 为准**；两者冲突时按 §10 的差异表执行 | 照抄原型 46px 金额 / 26px 主卡模糊 / 9.5px tab 标签 |

### 0.3 施工顺序总览

```text
1.4.0 Tokens 入库 ──► 1.4.1 骨架/导航/Sheet 容器 ──► 1.4.2 12 个组件 ──► 1.4.3 四页改造
                                                                       │
                      1.4.6 数据安全 P1（独立分包，可与 UI 并行） ◄──────┤
                                                                       ▼
                                          1.4.4 状态与极端场景 ──► 1.4.5 无障碍与降级 ──► 1.4.7 清理 + 真机验收
```

> 1.4.6a（服务层）可早于 UI 完成并直接进 `main`；1.4.6b（设置页集成）必须排在 1.4.3d 之后。详见 §9。

---

## 1. 基线事实（2026-12-13 复核）

### 1.1 仓库与门禁

| 项 | 事实 | 证据 |
|---|---|---|
| 分支 / HEAD | `main` @ `a5e3cac` | `git rev-parse --short HEAD` |
| 工作区 | 仅 `design/phase-1.3/` 为 untracked；`src/` 无改动 | `git status --porcelain` |
| 单元测试 | 7 文件 / 52 用例全通过 | `npm test`，见附录 C |
| 构建 | **本轮未运行** `npm run build`（避免写 `dist/`）；开工前必须补跑 | 计划要求 |
| CI | `.github/workflows/deploy.yml`：`npm ci` → `npm test` → `npm run build` → Pages 部署；**只在 push `main` / 手动触发**，无 PR 触发 | `.github/workflows/deploy.yml:1-56` |
| 部署形态 | GitHub Pages 项目站点 `/caelum-ledger/`，HTTP 无 SPA rewrite，深链靠 `public/404.html` | `vite.config.ts:5`、`README.md:56-57` |
| 设计产物 | 本目录未提交；实现轮开工时需一并提交（需授权） | `git status` |

> ⚠️ 因为 **push main 即部署**，§9 建议用长生命周期集成分支，避免半成品上线。

### 1.2 现状代码地图（全部 `src/` 文件）

| 文件 | 行数 | 现状职责 | 关键证据 |
|---|---:|---|---|
| `src/main.ts` | 22 | 创建 App / Router（4 条扁平路由）、启动建库、导入 `base.css` | 路由 `:15-18`；初始化失败文案 `:19-22`；样式导入 `:10` |
| `src/App.vue` | 82 | 全局壳、顶部品牌栏、底部 TabBar、更新横幅、SW 注册与更新状态机 | SW/更新 `:16-48`；壳与导航 `:51-59`；横幅 `:60-65`；record 全屏态 CSS `:68-82` |
| `src/views/LedgerView.vue` | 55 | 月度列表 + 汇总 + 月份切换 + 删除 + `?saved=1` toast | 删除 `:27`；saved 分支 `:29-36`、`:46`；月份/汇总/分组模板 `:40-44`；浮动加号 `:45` |
| `src/views/RecordView.vue` | 218 | 全屏记账/编辑：分段、金额、分类格、日期/备注、自定义键盘、底部保存 | 模板 `:100-141`；键盘/保存 `:132-140`；编辑删除 `:87-96`；输入 16px `:169-170`；紧凑高度 `:206-210`；暗色覆盖 `:211-217` |
| `src/views/StatisticsView.vue` | 17 | 三列汇总 + 支出分类排行（无趋势图） | 汇总/排行 `:14-16`；加载 `:12` |
| `src/views/SettingsView.vue` | 175 | 备份/恢复/CSV、关于、恢复确认弹窗（Teleport） | 数据行 `:82-87`；弹窗 `:97-120`；样式 `:122-174`（含 `backdrop-filter: blur(2px)` `:135-136`） |
| `src/styles/base.css` | **1**（压缩单行，9.6KB） | 全站视觉：字号 9–13px、月份按钮 31px、键帽 43px、TabBar 66px + `blur(18px)`、`.app-shell` 底部硬编码 100px、仅 1 处暗色块 | 选择器级证据均在该文件第 1 行，如 `.month-switch` 31×31、`.number-pad button` height 43、`.tabbar` 66px + backdrop-filter、`:root` 字号 token |
| `src/views/record-save.ts` | 49 | 保存用例纯函数（注入 createId/save/navigate/setSaving/setError） | `:35-49`；effects 契约 `:13-20` |
| `src/domain/money.ts` | 39 | 金额解析/校验/键盘输入/格式化 | `:1-39` |
| `src/domain/date.ts` | 22 | 本地日期、月份键/标签、合法性、未来日期 | `monthLabel` `:8-11`；`isFutureLocalDate` `:20-22` |
| `src/domain/id.ts` | 32 | UUID v4 生成与降级 | `:11-32` |
| `src/domain/categories.ts` | 11 | 8 支出 + 5 收入内置分类 | `:3-11` |
| `src/domain/types.ts` | 28 | Transaction / Category / AppSettings / BackupFile | `:1-28` |
| `src/repositories/db.ts` | 23 | Dexie v1 schema、单例、启动播种 | `version(1)` `:11-15`；播种 `:20-23` |
| `src/repositories/ledger.ts` | 23 | list / save / remove / categories / totals | `:5-23` |
| `src/services/backup.ts` | 171 | JSON 校验/导出/恢复、CSV 导出、下载 | 校验 `:86-126`；导出 `:138-141`；恢复 `:143-157`；下载 `:159-162`；CSV `:164-171` |
| `src/router/github-pages.ts` | 25 | 404 深链还原 | `:11-25` |
| `src/vite-env.d.ts` | 2 | Vite/PWA 类型引用 | — |
| `src/components/` | **不存在** | 无任何组件拆分 | 目录不存在（事实） |
| `src/styles/tokens.css` | **不存在** | 设计 token 未入库 | 目录不存在（事实） |

**结论**：现状是「4 个视图 + 1 张全站样式表」的单体结构；目标 B 方向需要新增样式分层与 12 个组件，并在**不破坏离线与数据路径**的前提下重排壳层。现有业务层（domain/repositories/services）已经闭环，重设计**不应**重写它们。

### 1.3 现状能力（避免误写）

| 能力 | 现状 | 证据 |
|---|---|---|
| 增删改、金额/日期校验 | 已实现 | `ledger.ts:9-15`、`money.ts:1-11`、`date.ts:13-22` |
| 月度列表按日分组、汇总 | 已实现（但分组是视图内 `computed`，无当天合计） | `LedgerView.vue:18-25`、`:44` |
| 统计分类排行 | 已实现，且目前**就没有趋势图/环形图** | `StatisticsView.vue:9,16` |
| JSON 备份/恢复、CSV 导出 | 已实现 | `backup.ts:138-171` |
| PWA 离线壳 + 深链 | 已实现 | `vite.config.ts:9-22`、`main.ts:12-18` |
| 月份标签含年份 | **已实现**（`2026年12月`）；01-audit D8 的「无年份感」表述与代码不符 | `LedgerView.vue:40`、`date.ts:8-11` |
| 深色模式 | 仅部分组件覆盖（全局仅 1 处媒体查询 + 组件局部覆盖） | `base.css:1`、`RecordView.vue:211-217`、`SettingsView.vue:165-174`、`App.vue:78-81` |
| 触控 44pt | 未系统落实：月份 31、键帽 43、列表删除无最小尺寸 | `base.css:1`（`.month-switch`/`.number-pad button`/`.delete-button`） |
| 原生 `confirm()` 删除 | 列表与编辑页两处 | `LedgerView.vue:27`、`RecordView.vue:89` |
| 保存反馈 | 依赖 `?saved=1` 查询参数 | `RecordView.vue:80`、`LedgerView.vue:29-36` |
| 导航图标 | 字符符号 `⌂ ◔ ⚙ ＋` | `App.vue:55-58` |
| 离线提示 | 无 | 01-audit M8 |

---

## 2. 目标架构与不可协商的实现决策

### 2.1 目标目录结构（新增部分标 `+`）

```text
src/
├── App.vue                       # 重写：全局壳 + 滚动容器 + 悬浮 TabBar + Toast/Offline/Update 横幅
├── main.ts                       # 微调：嵌套路由；导入 tokens/reset/typography/layout/components；mount 前应用材质偏好
├── components/                   # + 新建，仅 12 个 .vue（见 §3.3）
│   ├── AppTopBar.vue
│   ├── MonthStepper.vue
│   ├── AppTabBar.vue
│   ├── HeroCard.vue
│   ├── DayGroup.vue
│   ├── TransactionRow.vue
│   ├── SegmentedControl.vue
│   ├── CategoryGrid.vue
│   ├── AmountDisplay.vue
│   ├── NumberKeypad.vue
│   ├── BottomSheet.vue
│   └── PrimaryButton.vue
├── composables/                  # + 新建（非 .vue）
│   └── useSolidMaterial.ts       # 「降低透明度」开关：localStorage + <html> class
├── styles/
│   ├── tokens.css                # + 从 design/phase-1.3/tokens.css 原样复制
│   ├── reset.css                 # + 新建
│   ├── typography.css            # + 新建
│   ├── layout.css                # + 新建
│   ├── components.css            # + 新建：EmptyState / Skeleton / InlineError 等 class
│   └── base.css                  # 重写为 @import 聚合（1.4.7 完成；此前保留旧规则逐页下线）
├── views/                        # 四个视图全部重写模板 + 样式（脚本逻辑尽量复用）
│   ├── settings-restore.ts       # + D2 恢复/撤销状态机（1.4.6b）
│   ├── settings-export.ts        # + D3 导出状态机（1.4.6b）
│   └── StartupErrorView.vue      # + D4 升级失败阻塞页（1.4.6a-P4）
├── domain/ repositories/ router/ # 基本不动（见 §3.5）
└── services/                     # + 数据安全包（07 §5.1）：
    ├── export.ts                 # D3 导出能力阶梯（1.4.6a-P2）
    ├── safety-backup.ts          # D2 独立安全库快照（1.4.6a-P1）
    ├── storage-meta.ts           # D2/D3 元数据与 epoch
    └── backup-migrations.ts      # D4 备份迁移链（1.4.6a-P4）
```

### 2.2 样式分层与加载顺序

| 层 | 文件 | 内容 | 依赖 |
|---|---|---|---|
| Token | `src/styles/tokens.css` | 从 [tokens.css](tokens.css) 原样复制；唯一事实来源；**不得在组件里新增变量定义** | 无 |
| Reset | `src/styles/reset.css` | box-sizing、margin、`-webkit-text-size-adjust`、`-webkit-tap-highlight-color`、button/input reset、`:focus-visible`、`prefers-reduced-motion` 兜底 | tokens |
| Typography | `src/styles/typography.css` | `.cl-large-title / .cl-headline / .cl-body / .cl-subhead / .cl-footnote / .cl-caption / .cl-caption-2 / .cl-money*`，全部只引用 token（页面标题用 `.cl-large-title` 34px，见 §10 D-16） | tokens |
| Layout | `src/styles/layout.css` | `.cl-app / .cl-scroll / .cl-page / .cl-safe-* / .cl-material-green / .cl-tap / .cl-press / .cl-visually-hidden`（玻璃 class 在 components.css，见下） | tokens |
| Components | `src/styles/components.css` | 玻璃承载类 `.cl-glass-float / .cl-glass-nav`（全站仅此两 class 写 `backdrop-filter`，组件不自己写 @supports）+ 反馈类 `.cl-empty / .cl-skeleton / .cl-inline-error / .cl-badge` | tokens |
| 组件/页面 | `src/components/*.vue`、`src/views/*.vue` | 仅结构性布局 + 引用上面五层；禁止硬编码颜色/字号 | 以上五层 |

**加载顺序**：`main.ts` 保持 `import './styles/base.css'` 不变；`base.css` 重写为：

```css
@import './tokens.css';
@import './reset.css';
@import './typography.css';
@import './layout.css';
@import './components.css';
/* 1.4.0–1.4.6 期间：旧规则暂留在此文件，按页面迁移逐块删除；1.4.7 清空 */
```

> 为什么不在 1.4.0 直接删旧规则：旧 `base.css` 是四个页面的唯一视觉来源，先删会导致全站无样式。迁移策略是「新增层 → 页面逐个迁移 → 逐块删旧规则 → 最后只剩 @import」。

### 2.3 路由与 Sheet 呈现（关键决策）

**问题**：B 方向要求记账页是「浮在账本之上的底部 Sheet」，背后账本可见并被压暗。当前 `/record` 是独立路由（`main.ts:15-18`），切换会卸载 `LedgerView`，背后没有账本可透。

**决策：嵌套路由 + 同一路由树内渲染 Sheet**（目标态）：

```ts
// main.ts 目标结构（示意，非本轮代码）
{ path: '/', component: LedgerView, children: [
    { path: 'record', component: RecordView, meta: { overlay: true } }
  ] },
{ path: '/statistics', component: StatisticsView },
{ path: '/settings', component: SettingsView },
// 可选（对应 01-audit D9）：{ path: '/:pathMatch(.*)*', redirect: '/' }
```

| 点 | 决定 | 理由 |
|---|---|---|
| 子路由路径 | 子路由写 `'record'`（不带前导斜杠），最终 URL 仍是 `/record` | 保持现有深链、404.html 还原逻辑不变（`github-pages.ts` 不动） |
| 背景保持 | `LedgerView` 常驻，`RecordView` 作为其子 `RouterView` 渲染；Sheet 用 `Teleport to="body"` 覆盖 | 背景账本数据与滚动位置不丢；无需引入 store |
| 直接访问 `/record?id=` | 父路由先挂载、加载账本，再渲染 Sheet | 深链与编辑入口行为不变 |
| 关闭 Sheet | 「取消」`router.push('/')`；系统返回键由 Router 处理 | 与现有 `goBack()`（`RecordView.vue:48`）语义一致 |
| App.vue 的 `isRecord` | **删除**（`:8-12` 的隐藏导航与 `:68-82` 的 record 全屏态） | TabBar 与顶部胶囊留在 Sheet 背后（被 scrim 压暗），不再需要全屏模式 |
| 动画 | 只做进入动画（`--cl-dur-sheet`）；退出不做（路由切换即卸载） | 避免为退场动画引入额外的保持挂载逻辑；reduced-motion 下时长归零 |

> 若实现中发现嵌套路由影响过深（例如滚动锁、KeepAlive），**备用方案**：保持扁平路由，在 `App.vue` 用 `<RouterView v-slot>` + 两个命名视图同时渲染 Ledger 与 Sheet。禁止的方案：给 Sheet 做「假背景」截图。

### 2.4 状态归属（不引入 Pinia / 全局 store）

| 状态 | 归属 | 说明 |
|---|---|---|
| 月度数据、汇总、分组 | `LedgerView` 局部 | 沿用现有 `load()` 逻辑（`LedgerView.vue:25`），只改渲染 |
| 记账草稿 | `RecordView` 局部 | 沿用 `ref` + `record-save.ts`（不动） |
| 保存成功/错误 Toast | `App.vue` 内 `provide('toast', toast)` + 全局容器 | 替代 `?saved=1`（`RecordView.vue:80`、`LedgerView.vue:29-36`）；不新建 .vue/依赖 |
| 离线/更新横幅 | `App.vue` | 沿用 `useRegisterSW`（`App.vue:16-28`），只改外观；离线提示是否新增见 §10 D-09 |
| 「降低透明度」 | `src/composables/useSolidMaterial.ts` + `localStorage` | 不写 IndexedDB `settings` 表（避免 schema/迁移耦合；该表目前无 UI 使用，见 01-audit S4） |
| 恢复确认 | `SettingsView` 局部 + `BottomSheet variant="confirm"` | 替换 Teleport 自绘弹窗（`SettingsView.vue:97-120`） |
| 空态/骨架/行内错误 | 页面标记 + `components.css` class | 不单独建组件（05 已定） |

### 2.5 滚动、安全区、键盘

| 主题 | 目标规则 | 验证方式 |
|---|---|---|
| 壳高度 | `.cl-app { height: 100dvh; overflow: hidden; }`（`100vh` 仅作声明顺序 fallback） | Safari 工具栏收起/展开不跳动 |
| 滚动容器 | 只有 `.cl-scroll` 一个纵向滚动容器（`overscroll-behavior: contain`）；页面内容不得再各自 `overflow-y` | 滚动时无嵌套双滚动条 |
| 底部预留 | `padding-bottom: calc(var(--cl-tabbar-height) + var(--cl-tabbar-inset) + var(--cl-safe-bottom) + var(--cl-space-3))`（390 档 = 124），**禁止**硬编码 100px（现状见 `base.css:1` `.app-shell`） | 滚到底最后一行不被 TabBar 挡住（05 §0.4） |
| Sheet 内部 | Sheet 顶 = `max(var(--cl-sheet-top), calc(var(--cl-safe-top) + var(--cl-space-9) + var(--cl-space-1)))`（390 档 99）；内部三段：顶固定 / 唯一滚动表单 / 底固定（键区 + 保存）；键盘区/保存区 `flex: none` | 375×812 不出现整页滚动才能保存（06 §3.1） |
| 安全区 | 顶部：`padding-top: var(--cl-safe-top)`；底部：`max(8px, var(--cl-safe-bottom))`；Sheet 底部按钮：`padding-bottom: max(12px, var(--cl-safe-bottom))` | 刘海/Home Indicator 无遮挡 |
| 系统键盘（备注输入） | 备注行聚焦时**隐藏自定义数字键盘**，只保留系统键盘；`font-size: 16px` 防聚焦缩放（现状已修，`RecordView.vue:169-170`） | 聚焦不放大；键盘不遮挡正在输入的行 |
| 数字键盘 | 自定义键盘只用于金额；键高 token 化（见 §10 D-06） | 44pt 命中 |
| 键盘兜底（必备） | 备注聚焦：隐藏键区 → 保存条上移贴键盘（`top = --cl-vv-bottom − var(--cl-space-2) − 52`）+ 表单滚到聚焦字段；Sheet 上沿固定。按 06 §3.4 用 `visualViewport`，只在记账 Sheet 内生效 | 键盘弹起时保存按钮不被遮挡（06 R12） |

### 2.6 材质与模糊预算（可验收）

| 材质 | 使用位置 | 实现 | 是否模糊 |
|---|---|---|---|
| 深绿主卡 | 账本/统计的 HeroCard | `background: var(--cl-material-green)` + 内高光 | **否**（tokens 明确「半透明实色，不加模糊」；加了会超 25% 预算，见下） |
| 悬浮玻璃 | AppTabBar、品牌胶囊、月份胶囊（**仅此 3 类**，05 §1.1） | `var(--cl-glass-bg)` + `blur(var(--cl-blur-float/nav))` + 内高光 | 是（全站仅 3 处） |
| 近不透明卡片 | 日分组卡、设置卡、排行卡、Sheet 面板 | `var(--cl-surface-translucent)` / `var(--cl-bg-elevated)` | 否 |
| 遮罩 | Sheet 背景 | `var(--cl-scrim)`（只压暗） | **否**（原型 `directions.html:336` 的 `blur(3px)` 与 tokens 注释冲突，按 tokens 执行） |

**模糊面积预算（390×844 = 329,160 px²）**

| 元素 | 估算尺寸 | 面积 | 占比 |
|---|---:|---:|---:|
| 悬浮 TabBar | 362 × 64 | 23,168 | 7.04% |
| 品牌胶囊 | 96 × 44（圆角矩形 ≈3,809） | ≈3,809 | 1.16% |
| 月份胶囊 | 176 × 44（≈7,329） | ≈7,329 | 2.23% |
| 悬浮 TabBar | 362 × 64（≈22,289） | ≈22,289 | 6.77% |
| **合计（保守外接）** | — | **≈33,426** | **10.16%** |
| 扣除不透明 FAB（54 圆，≈2,290） | — | **≈31,136** | **9.46%**（可见模糊，05 §1.2） |
| 上限 | — | 82,290 | 25% |

> 其他档位（05 §1.2）：375×812 保守 10.66%、430×932 8.98%，均 ≤25%。
>
> 反证：HeroCard 为 350×180（05 §4.3），若也加模糊约 6.2 万 px²（≈19%），叠加三处玻璃后约 **29% > 25%**，直接违反用户约束。这就是「主卡不模糊」的量化理由。实现后必须用 §6.4 T2 实测，以实测为准。

**禁止项**（写进代码评审检查单）：
- 任何正文/列表/卡片元素出现 `backdrop-filter`；
- 玻璃元素相互嵌套（如胶囊里再放玻璃 chip；原型 `.b-chip` 的 `blur(6px)` 属于此类，实现时删除）；
- Sheet、遮罩、Toast 使用 `backdrop-filter`；
- 全屏/大面积渐变或彩色阴影。

### 2.7 组件边界（为什么恰好 12 个）

需求文档（00-brief §7）标题写「12 个组件」，但表格实际列了 14 项。本计划把它收敛为 **12 个 .vue 文件 + 反馈类用 CSS class / App.vue 实现**，与 05-components.md 已对齐：

| 00-brief 列出的名字 | 本计划落点 | 理由 |
|---|---|---|
| TopBar | `AppTopBar.vue` | 保留（悬浮品牌胶囊 + month slot） |
| TabBar | `AppTabBar.vue` | 保留 |
| MonthStepper | `MonthStepper.vue` | 保留（命中区 44） |
| HeroCard | `HeroCard.vue` | 保留（账本/统计共用） |
| GroupCard | `DayGroup.vue` | 合并为「日标题 + 卡片容器 + slot」 |
| ListRow | `TransactionRow.vue` | 保留 |
| SegmentedControl | `SegmentedControl.vue` | 保留 |
| CategoryGrid | `CategoryGrid.vue` | 保留（含 inactiveId 处理 D12） |
| AmountDisplay | `AmountDisplay.vue` | 保留 |
| Keypad | `NumberKeypad.vue` | 保留（命名不是 Keypad.vue） |
| PrimaryButton | `PrimaryButton.vue` | 保留（含 loading/success/error 与 danger） |
| ConfirmSheet | `BottomSheet.vue variant="confirm"` + 视图内内容 | 统一 Sheet 实现，避免第二套玻璃/焦点/安全区逻辑 |
| EmptyState | `components.css` 的 `.cl-empty` + 页面内标记 | 只有两种文案形态，抽象收益低 |
| Toast | `App.vue` 的 `provide/inject` + 容器 | 全局单例，不需要组件实例 |
| （新增） | `BottomSheet.vue` | 记账 form 与恢复/删除 confirm 共用，是 12 个之一 |

> 05-components.md 已确认上述文件名与 props/emits；**若后续 05 再调整，以 05 为准**，本文件 §3.3 作对照参考，不允许两套命名同时存在。

### 2.8 与数据层的关系（先说清楚，防止顺手重写）

- **UI 重设计不需要改任何业务规则**：金额仍为整数分、日期仍为本地 `YYYY-MM-DD`、IndexedDB 仍是唯一数据源（AGENTS.md）。
- 组件只消费 `Transaction / Category` 类型（`src/domain/types.ts`），不直接碰 Dexie。
- 唯一允许的 UI 期数据层改动是**为修缺陷**而做的行为等价抽取（`date.ts` 增加 `shiftMonthKey`）与数据安全 P1（1.4.6，独立包）。明细见 §3.5。

---

## 3. 现状 → 目标：文件级映射

### 3.1 总览表

| # | 文件 | 现状 | 目标动作 | 所属阶段 | 备注 |
|---|---|---|---|---|---|
| 1 | `src/styles/tokens.css` | 不存在 | **新增**：从 [tokens.css](tokens.css) 原样复制（已含 v1.1 组件级 token：`--cl-key-height`/`--cl-button-height` 等） | 1.4.0 | 唯一事实来源 |
| 2 | `src/styles/reset.css` | 不存在 | **新增** | 1.4.1 | 全局 reset |
| 3 | `src/styles/typography.css` | 不存在 | **新增** | 1.4.1 | 字阶类 |
| 4 | `src/styles/layout.css` | 不存在 | **新增** | 1.4.1 | 壳/滚动/安全区/材质类 |
| 5 | `src/styles/components.css` | 不存在 | **新增** | 1.4.1 | 空态/骨架/行内错误等反馈类 |
| 6 | `src/styles/base.css` | 9.6KB 单行全站样式 | **重写为 @import 聚合**；旧规则逐页删除，1.4.7 清空 | 1.4.0 起、1.4.7 完成 | 期间保留旧规则保证可运行 |
| 7–18 | `src/components/*.vue`（12 个） | 目录不存在 | **新增** | 1.4.2 | 见 §3.3 |
| 19 | `src/App.vue` | 全局壳 + 字符导航 + record 全屏态 | **重写** | 1.4.1 + 1.4.4 | 含 Toast/Offline/Update 横幅；见 §3.4 |
| 20 | `src/views/LedgerView.vue` | 55 行 | **重写模板 + 样式**，脚本逻辑保留/小改 | 1.4.3a | M1 范围 |
| 21 | `src/views/RecordView.vue` | 218 行全屏页 | **重写为 Sheet 子路由**，复用保存逻辑 | 1.4.3b | 键盘/Sheet 重点 |
| 22 | `src/views/StatisticsView.vue` | 17 行 | **重写模板 + 样式**；三列卡改 HeroCard（含环形图）+ 排行卡 | 1.4.3c | 环形图 = 排行图形汇总，非趋势图（06 §4） |
| 23 | `src/views/SettingsView.vue` | 175 行 | **重写模板 + 样式**；确认弹窗换 BottomSheet；加「降低透明度」开关；集成 P1 流程 | 1.4.3d + 1.4.6b | 两次改动，注意顺序 |
| 24 | `src/main.ts` | 22 行 | **微调**：嵌套路由；样式导入不变；mount 前应用材质偏好 | 1.4.1 / 1.4.5 | 见 §2.3/§2.4 |
| 25 | `src/views/record-save.ts` | 49 行 | **不动** | — | 保存契约稳定；Toast 由视图的 `navigate` 回调触发 |
| 26 | `src/domain/date.ts` | 22 行 | **新增** `shiftMonthKey()`（行为等价抽取）；RecordView 改用 `isFutureLocalDate` | 1.4.3a | 修 D8/可测性，不改语义 |
| 27 | `src/domain/money.ts` | 39 行 | **UI 不动**；数据包若修 D13 再加整数格式化 helper | 1.4.6a（可选） | 金额展示继续用 `formatFen` |
| 28 | `src/domain/types.ts` | 28 行 | **不动**（除非 D4 需要备份类型扩展） | 1.4.6a | 数据包决定 |
| 29 | `src/domain/categories.ts` | 11 行 | **不动** | — | — |
| 30 | `src/domain/id.ts` | 32 行 | **不动** | — | — |
| 31 | `src/repositories/db.ts` | 23 行 | **UI 不动**；D2 仅导出 `DB_NAME`、D4 加迁移/启动序列（07 P1/P4） | 1.4.6a | UI 包**禁止**改 schema；D4 的 `version(2)` 只在真实变更时加 |
| 32 | `src/repositories/ledger.ts` | 23 行 | **UI 不动** | — | 现有查询足够支撑四页 |
| 33 | `src/services/backup.ts` | 171 行 | **UI 不动**；07 P1/P2/P4 改（一致读/编排/序列化/哈希/版本链） | 1.4.6a | 必须独立 PR；P1/P2/P4 共用，禁止并行 |
| 34 | `src/services/export.ts` | 不存在 | **新增**（07 P2）：导出能力阶梯/分享结果分类/哈希 | 1.4.6a | 07 §3.7 |
| 34a | `src/services/safety-backup.ts` | 不存在 | **新增**（07 P1）：独立安全库 `caelum-ledger-safety` + 快照 CRUD/淘汰 | 1.4.6a | 07 §2.6 |
| 34b | `src/services/storage-meta.ts` | 不存在 | **新增**（07 P1/P2）：lastExport / dataEpoch / 多标签刷新 | 1.4.6a | 07 §2.6/§3.7 |
| 34c | `src/views/settings-restore.ts` | 不存在 | **新增**（07 P1）：恢复/撤销状态机纯函数 | 1.4.6b | 可单测，不依赖 jsdom |
| 34d | `src/views/settings-export.ts` | 不存在 | **新增**（07 P2）：导出状态机纯函数 | 1.4.6b | 07 §3.7 |
| 34e | `src/repositories/schema.ts` | 不存在 | **新增**（07 P4）：DB_NAME/VERSION/STORES/MIGRATIONS | 1.4.6a | 07 §4.7 |
| 34f | `src/repositories/raw-dump.ts` | 不存在 | **新增**（07 P4）：不依赖 Dexie 的原始导出 | 1.4.6a | 07 §4.7 |
| 34g | `src/services/backup-migrations.ts` | 不存在 | **新增**（07 P4）：备份版本迁移链 | 1.4.6a | 07 §4.7 |
| 34h | `src/views/StartupErrorView.vue` | 不存在 | **新增**（07 P4）：升级失败阻塞页 | 1.4.6a | 07 §4.7 |
| 35 | `src/router/github-pages.ts` | 25 行 | **不动** | — | 深链还原逻辑与嵌套路由兼容 |
| 36 | `src/composables/useSolidMaterial.ts` | 不存在 | **新增** | 1.4.5 | 非 .vue；Toast 不建文件（App.vue provide/inject） |
| 37 | `index.html` | 18 行 | **微调**：暗色 `theme-color`（1.4.5）；D5-③ CSP 由构建注入（07 P0，不直接写死） | 1.4.5 / 1.4.6a | 需授权 |
| 38 | `vite.config.ts` | 24 行 | **UI 不动**；D5-③ P0 加 `transformIndexHtml` CSP + SRI 插件（07 P0）；manifest 增强属 S6 | 1.4.6a | 与 P3 的 base/_headers 改动冲突，P0 先做 |
| 39 | `package.json` | 28 行 | **不动**（默认不新增依赖） | — | 见 §6.3 |
| 40 | `tests/unit/*.test.ts` | 7 文件 / 52 用例 | **扩展 / 新增** | 1.4.2 / 1.4.6a | 见 §6 |
| 41 | `README.md` | 75 行 | **最后更新**（验收结果、已知限制） | 1.4.7 | 可选但推荐 |
| 42 | `AGENTS.md` | — | **不动** | — | — |

### 3.2 样式层：`base.css` 拆分细则

| 旧 `base.css` 中的选择器/规则（`src/styles/base.css:1`） | 目标去处 | 备注 |
|---|---|---|
| `:root` 字体/颜色/旧变量 `--ink/--muted/--line/--paper/--green/--green-dark/--soft` | `reset.css`（字体/背景/字体平滑）+ `tokens.css`（变量） | 旧变量在页面迁移期间保留在 `base.css` 兼容块，页面全迁完后删除 |
| `*`, `body`, `button,input` 等 reset | `reset.css` | 增加 `text-size-adjust`、`tap-highlight`、`focus-visible` |
| `h1/h2`、`.eyebrow`、`.brand`、`.privacy-note`、`.month-label`、金额字号类 | `typography.css` 的 `.cl-*` 类 | 旧类名随页面迁移删除 |
| `.app-shell`、`.page`、`.topbar`（旧）、`.tabbar`（旧）、`.floating-add`、`.record-page`、`.record-scroll`、`.record-footer` | `layout.css` 的 `.cl-*` 类 | 旧布局类随 App/Record 重写删除 |
| 业务组件样式（`.summary-card`、`.transaction-row`、`.category-grid`、`.number-pad`、`.setting-row`、`.rank-row`、`.restore-*` 等） | 各 `.vue` 的 `<style scoped>`，只用 token | 不在 `layout.css` 重复 |
| 暗色覆盖 `@media (prefers-color-scheme: dark)` | 全部删除；暗色只由 tokens 语义层负责 | 组件内**不允许**再写暗色媒体查询（除非布局例外，需评审） |
| `@media (min-width:600px)` | 删除；用 token 的 390/430 断点 + `.cl-page` max-width 680 | 见 tokens `--cl-page-max` |

### 3.3 组件层：12 个 `.vue`（契约以 05-components.md 为准）

> 所有金额 props 均为**整数分**，格式化在组件内调 `formatFen`（`src/domain/money.ts:37-39`）。状态文案与视觉细节见 05。

| # | 文件 | Props | Emits | 关键约束 / token |
|---|---|---|---|---|
| 1 | `AppTopBar.vue` | `{ homeHref?: string }`（默认 `'/'`）；具名 slot `month` | 无 | 固定悬浮容器 + 左上品牌胶囊；`position: fixed`；`top: calc(var(--cl-safe-top) + var(--cl-space-2))`；玻璃材质用 `components.css` 的 `.cl-glass-float`（不自己写 @supports）；`z-index: var(--cl-z-nav)`；品牌胶囊 96×44、月份胶囊 176×44（05 §0.4）；品牌链接带 `aria-label` |
| 2 | `MonthStepper.vue` | `{ modelValue: string; label: string; loading?: boolean; error?: boolean; min?: string; max?: string }` | `update:modelValue(month: string)`、`retry()` | 右上月份胶囊；左右按钮**实际盒 44×44**（视觉可小）；标签用传入 `label`（页面用 `monthLabel()` 生成，含年份）；加载/错误态由 05 定义 |
| 3 | `AppTabBar.vue` | `{ active: 'ledger' \| 'stats' \| 'settings'; items: { key: string; label: string; to: string }[]; showFab?: boolean; fabDisabled?: boolean }` | `fab-click()` | 悬浮胶囊导航 + 中央 FAB；`--cl-tabbar-height/inset`、`--cl-fab-size`、`--cl-glass-*`、`--cl-blur-nav`；每项实际盒 ≥44×44；`<nav aria-label="主导航">`、`aria-current="page"`；FAB 54×54；`showFab` 默认 `true`，空账本时 `false`（05 §3.5，与现有 `ledgerEmpty` 等价） |
| 4 | `HeroCard.vue` | `{ expense: number; income: number; balance: number; monthLabel: string; loading?: boolean; error?: boolean }` | `retry()` | 深绿主卡；**无 backdrop-filter**；`--cl-material-green`、`--cl-radius-xl`、`--cl-fs-money-xl`（44px）；奶油色文字 `--cl-text-on-material`；`role="group"` + `aria-label`；统计页复用同一组件；统计变体需环形图 slot（05 §4 未定义，见 §10 D-20） |
| 5 | `DayGroup.vue` | `{ date: string; dateLabel: string; weekday: string; expense: number; income: number; count: number }` | `edit(id: string)` | 日标题在卡外（日期 + 周几 + 当天合计）；卡 `--cl-surface-translucent`、`--cl-radius-lg`；行通过 slot 传入；`edit` 为契约转发，若最终由行自行 emit 以 05 为准 |
| 6 | `TransactionRow.vue` | `{ id: string; type: 'expense' \| 'income'; amount: number; categoryName: string; categoryIcon: string; note?: string }` | `edit(id: string)` | 整行可点进入编辑；**本轮不在行内放删除**（删除移到编辑 Sheet 底部，§10 D-07）；金额右对齐 + `tabular-nums`；行高 `--cl-row-height`；图标 `--cl-row-icon`；`aria-label` 含分类 + 金额 |
| 7 | `SegmentedControl.vue` | `{ modelValue: 'expense' \| 'income'; disabled?: boolean }` | `update:modelValue(type)` | 胶囊分段（支出/收入）；高度 ≥44；`role="radiogroup"` + `aria-checked`；切换 200ms（`--cl-dur-state`） |
| 8 | `CategoryGrid.vue` | `{ categories: { id: string; name: string; icon: string }[]; modelValue: string; disabled?: boolean; inactiveId?: string; loading?: boolean; error?: string }` | `update:modelValue(id)`、`retry()` | 4 列网格；选中 = `--cl-accent-soft` 底 + 绿图标 + 绿标签；每 tile 实际盒 ≥44 高；`aria-pressed`；`inactiveId` 用于编辑态「已停用分类」可见（修 D12）；空/错误态不得静默 |
| 9 | `AmountDisplay.vue` | `{ value: string; error?: string; label?: string }`（label 默认 `'金额（元）'`） | `clear()` | `--cl-fs-money-xl`；`--cl-num-variant`；货币符号小一号；错误文案 `aria-live="polite"`；清空按钮 44×44 |
| 10 | `NumberKeypad.vue` | `{ disabled?: boolean; physicalKeyboard?: boolean }`（默认 `true`） | `key(key: '0'..'9' \| '.' \| 'del')`、`clear()` | 3×4；键 111×48（紧凑档 `--cl-key-height-compact` 44；取档见 §10 D-19）；高度用 `--cl-key-height` / `--cl-key-height-compact`；退格 `aria-label`；按压态 `--cl-dur-press`；桌面物理键盘输入按 05 规范（现状未支持，S3 另排期） |
| 11 | `BottomSheet.vue` | `{ open: boolean; title: string; variant?: 'form' \| 'confirm'; dismissible?: boolean; dirty?: boolean }` | `update:open(v)`、`close(reason: 'esc' \| 'scrim' \| 'drag' \| 'cancel')`、`discard()`、`opened()`、`closed()` | `Teleport to="body"`；scrim **不模糊**；面板**不模糊**（`--cl-bg-elevated`）；`--cl-radius-sheet`、`--cl-sheet-top`、`--cl-grabber-*`；Esc/点遮罩关闭（`dismissible=false` 时禁止）；`dirty` 时关闭先 `discard` 确认；焦点陷阱 + 打开聚焦「取消」；关闭回焦触发元素；锁背景滚动；`role="dialog"` `aria-modal="true"` |
| 12 | `PrimaryButton.vue` | `{ label: string; state?: 'idle' \| 'loading' \| 'success' \| 'error'; variant?: 'primary' \| 'danger'; ariaDisabledReason?: string }` | `click(event: MouseEvent)` | 高 `--cl-button-height`（52）；`--cl-radius-md`；loading 时 `aria-busy` + 文案切换；danger 用 `--cl-danger`；禁用态需要有可读原因（`ariaDisabledReason`） |

**反馈类 / 非组件实现（05 已定）**

| 名称 | 落点 | 要求 |
|---|---|---|
| EmptyState | `src/styles/components.css` 的 `.cl-empty` + 页面内标记 | 图形 + 一句解释 + 一个主按钮；不允许只有一行灰字 |
| Skeleton / InlineError | 同上（`.cl-skeleton / .cl-inline-error`） | 加载 ≤300ms 不闪烁；错误可重试 |
| Toast | `App.vue` 内 `provide('toast', toast)` + 容器 | `role="status"`、`aria-live="polite"`、2s 自动消失、位于 TabBar 上方 + 安全区 |
| OfflineBanner / UpdateBanner | `App.vue` | 层级低于 Sheet/Toast；不遮挡主操作 |
| ConfirmSheet（恢复/删除） | `BottomSheet variant="confirm"` + 视图内内容 | 默认焦点取消；恢复显示账单数对比 + 空备份勾选 + P1 安全备份提示 |

### 3.4 页面层改造点

#### 3.4.1 `src/App.vue`（重写）

| 现状 | 目标 | 证据 |
|---|---|---|
| `isRecord` 隐藏 topbar/tabbar，record 全屏态 CSS | 删除；壳统一为 100dvh + 单一滚动容器 + 悬浮 TabBar | `App.vue:8-12,51-59,68-82` |
| 字符图标导航（`⌂ ◔ ⚙ ＋`） | `AppTabBar.vue` + 线性图标（24pt 网格，1.7pt 描边） | `App.vue:55-58` |
| 更新横幅（黑底胶囊） | token 化横幅；成功路径 `clearTimeout` 修 D8；注册失败给「重试」 | `App.vue:30-48,60-65` |
| 无离线提示 | 可选新增离线横幅（§10 D-09） | 01-audit M8 |
| `provide('ledgerEmpty')` 控制加号 | 保留语义，映射到 `AppTabBar` 的 `showFab`；空账本隐藏 FAB，由空态主按钮承担「记一笔」（05 §3.5） | `App.vue:10-12` |
| 无全局 Toast 容器 | 新增 `toast()` provide/inject + 容器 | 新能力 |
| 更新横幅与 Sheet 层级 | `--cl-z-*` 分层：nav 20 / tabbar 40 / scrim 45 / sheet 50 / toast 60 | tokens 已定义 |

#### 3.4.2 `src/views/LedgerView.vue`（重写模板 + 样式）

| 改造点 | 现状证据 | 目标 |
|---|---|---|
| 顶部 | `heading-row` + 31px 月份按钮 `:40` | `AppTopBar`（品牌胶囊 + `MonthStepper` 放 month slot） |
| 标题 | `h1` 29px（base.css） | `.cl-large-title` 34px（05 §0.5 / 06 §1.2；04 §3 的 30px 方案作废） |
| 主卡 | `.summary-card` 实色浅绿 `:41` | `HeroCard`（深绿材质、无模糊、44px 主数字、收入/结余 chips） |
| 分组 | `grouped` 视图内计算 `:19-23`，`day-heading` 无当天合计 `:44` | `DayGroup`：日期标题 + 当天合计（用户要求 4） |
| 行 | `transaction-row` 含 `×` 删除 `:44` | `TransactionRow`（无删除），点击进编辑 |
| 删除 | 原生 `confirm()` `:27` | 删除入口移到编辑 Sheet；Sheet 确认 + 可选撤销（§10 D-07） |
| 保存反馈 | `?saved=1` + 本地 toast `:29-36,46` | `toast()`；移除 query 状态（修 D5） |
| 浮动加号 | `.floating-add` `:45` | 删除，使用 `AppTabBar` 中央 FAB |
| 空态 | `.empty-state` 简版 `:43` | `.cl-empty`（图形 + 解释 + 主按钮） |
| 加载/错误 | `load()` 无 catch `:25,29-30` | 错误态 + 重试（1.4.4） |
| 月份逻辑 | `shiftMonth` 内联 `:26` | `date.ts` 的 `shiftMonthKey()`（新函数） |

#### 3.4.3 `src/views/RecordView.vue`（重写为 Sheet）

| 改造点 | 现状证据 | 目标 |
|---|---|---|
| 呈现 | 独立全屏路由 `main.ts:15-18` | 嵌套子路由 + `BottomSheet variant="form"`（§2.3） |
| 头部 | 取消/标题/删除/保存混排 `:103-107` | 仅「取消 + 标题」；**顶部不放保存**（用户决策 2） |
| 删除 | 顶部「删除」`:105` | **保留在编辑态顶部右侧 44×44**（06 §3.3 R2：不放拇指区底部）；`BottomSheet variant="confirm"` 二次确认，取消为默认焦点 |
| 分段/金额/分类 | `.type-switch / .amount-entry / .category-grid` `:111-124` | `SegmentedControl / AmountDisplay / CategoryGrid` |
| 日期/备注 | 原生 input `:125-128` | 两枚胶囊字段（日期点开原生 date picker；备注 input 16px）；备注聚焦时隐藏数字键盘（§2.5） |
| 键盘 | `:133-138` 键高 42–43 | `NumberKeypad` + `--cl-key-height`（390/375 用 `--cl-key-height-compact` 44，见 D-19） |
| 保存 | 底部按钮 `:139`（唯一保存点，符合决策 2） | `PrimaryButton` 固定在 Sheet 底部 + 安全区 |
| 滚动 | `.record-scroll` `:145-152` | Sheet 内部滚动区；表单在 375×812 不整页滚动 |
| 编辑态分类不可见（D12） | `available` 只显示 active `:25` | 传 `inactiveId` 到 `CategoryGrid`，标「已停用」或强制重选（1.4.4） |
| 未来日期校验 | 内联 `date.value > localDate()` `:35` | 改用 `isFutureLocalDate()`（`date.ts:20-22`，行为不变） |
| 保存跳转 | `navigate: router.push({ query: { saved:'1' } })` `:80` | `toast('已保存')` 后 `router.push('/')` |

#### 3.4.4 `src/views/StatisticsView.vue`（重写模板 + 样式）

| 改造点 | 现状证据 | 目标 |
|---|---|---|
| 月份 | 31px 按钮 `:14` | `AppTopBar` + `MonthStepper` |
| 汇总 | 三列白卡 `:15` | `HeroCard`（深绿材质、总支出主数字、收入/结余 chips + 104px 环形图，同源聚合；06 §4.1） |
| 排行 | `rank-row` + 进度条 `:16` | 排行卡：名称 + 金额 + 占比 + 细条（条高 ≥4，避免 3px） |
| 图表 | 现状没有趋势图；B 原型有环形图 | **保留环形图**（06 §4：排行的图形汇总，不是趋势图）；内联 SVG，不引图表库；不做任何时间序列 |
| 空态/错误 | 仅一行灰字 `:16` | `.cl-empty` + 错误重试 |
| 导航 active | `route.path === '/statistics'`（`App.vue:8`） | 传 `active="stats"` |

#### 3.4.5 `src/views/SettingsView.vue`（重写模板 + 样式 + P1 集成）

| 改造点 | 现状证据 | 目标 |
|---|---|---|
| 数据管理 | `.settings-group` 3 行 `:82-87` | 大圆角分组卡（`--cl-radius-lg`），行高 ≥58，图标绿色浅底 |
| 恢复确认 | 自绘 Teleport 弹窗 + `blur(2px)` `:97-120`、`:135-136` | `BottomSheet variant="confirm"`；scrim 不模糊；显示「备份 N 笔 / 当前 M 笔」；空备份勾选；P1 安全备份提示（1.4.6b） |
| 下载反馈 | 无条件「备份文件已生成」`:22` | 按 1.4.6a 的可验证结果反馈；失败给可理解下一步（修 D3/D10/D14） |
| 文件命名 | UTC 日期 `:21` | `localDate()`（`date.ts:1-4`）（修 D14） |
| CSV | 无提示 `:86` | Toast 成功/失败；仅查看说明（修 D10） |
| 版本号 | 硬编码 v0.1.0 `:90` | 来自构建注入或 `package.json`（修 D14，1.4.7 可选） |
| 无障碍设置 | 无 | 新增「降低透明度」开关（`useSolidMaterial`）；不提供深色手切（决策 6 / brief §10） |
| 恢复中/备份为空 | 已有部分 `:103-112` | 保留语义，改为 Sheet 形态 + 加载态 |
| P1 新界面（1.4.6b） | 无 | 4 个新面：备份状态行、导出 Sheet、恢复结果 Sheet（含撤销）、快照管理；全部在设置页 + `BottomSheet` 内，不新增页面（07 §0.4） |

### 3.5 数据层：是否需要改（区分「UI 重设计」与「修缺陷」）

| 文件 | UI 重设计是否需要改 | 因为修缺陷/数据安全才改 | 说明 |
|---|---|---|---|
| `src/views/record-save.ts` | **否** | 否 | 保存契约（`RecordSaveDraft`/`RecordSaveEffects`）不变；Toast 在视图的 `navigate` 回调里触发，无需改本文件 |
| `src/domain/types.ts` | **否** | 可能（D4 备份扩展） | 若备份 schema 升级加字段，才动；UI 不感知 |
| `src/domain/categories.ts` | **否** | 否 | 默认分类不变 |
| `src/domain/money.ts` | **否** | 可选（D13 CSV 整数格式化） | 展示用 `formatFen` 已满足「两位小数/千分位」；CSV 的浮点问题归数据包 |
| `src/domain/date.ts` | **是（最小改动）** | 是（D8 可测性） | 新增 `shiftMonthKey(key, delta)`；`monthLabel`/`isFutureLocalDate` 复用 |
| `src/domain/id.ts` | **否** | 否 | — |
| `src/repositories/db.ts` | **否** | 是（D2 导出 `DB_NAME`；D4 migration/启动序列；D1/D7） | UI 包**禁止**改 `version()/stores()`；`version(2)` 只在真实变更时加 |
| `src/repositories/ledger.ts` | **否** | 可选（D1 分类兜底查询） | 现有 `list/save/remove/categories/totals` 足够四页使用 |
| `src/services/backup.ts` | **否** | 是（D2/D3/D4） | 必须独立分包；恢复事务与校验逻辑不能与 UI 混改 |
| `src/services/safety-backup.ts`（新增） | **否** | 是（D2） | 独立安全库 `caelum-ledger-safety`，主 schema 不动（07 §2.4） |
| `src/services/storage-meta.ts`（新增） | **否** | 是（D2/D3） | localStorage 元数据与 dataEpoch；多标签刷新提示 |
| `src/services/export.ts`（新增） | **否** | 是（D3） | 能力探测/分享/下载/复制/哈希（07 §3.6） |
| `src/services/backup-migrations.ts`（新增） | **否** | 是（D4） | 纯函数迁移链；版本分派 |
| `src/repositories/schema.ts` + `raw-dump.ts`（新增） | **否** | 是（D4） | 版本单一事实来源 + 原始导出 |
| `src/main.ts` | **是（最小改动）** | 是（D4 启动序列；D5 P0 不改） | 现有初始化/失败文案在 `main.ts:19-22`；P4 插入升级阻塞引导 |
| `src/views/settings-restore.ts` / `settings-export.ts`（新增） | **否** | 是（D2/D3） | 视图逻辑纯函数，配合 1.4.6b |
| `src/views/StartupErrorView.vue`（新增） | **否** | 是（D4） | 升级失败阻塞页；重试/导出原始数据 |
| `src/router/github-pages.ts` | **否** | 否 | 嵌套路由不改 URL 形态，无需动 |

> 判定口径：**UI 重设计 PR 只要碰了 `backup.ts`/`db.ts` 就退回**；数据安全 PR 只要碰了 `src/components/` 或四个视图的模板就要拆开（设置页集成除外，见 §9）。

### 3.6 配置 / 测试 / 文档

| 文件 | 动作 | 阶段 | 说明 |
|---|---|---|---|
| `index.html` | 微调 | 1.4.5 / 1.4.6a | 增加暗色 `theme-color`（`media="(prefers-color-scheme: dark)"`，值取 tokens 的 `#151714`）；CSP 由构建注入（07 P0）；**保留** `viewport-fit=cover` 与 16px 输入防缩放 |
| `vite.config.ts` | 数据安全 P0 改 | 1.4.6a | `transformIndexHtml` 注入 CSP（仅 build）+ SRI 插件；manifest `theme_color` 保持；S6 不属本轮 |
| `package.json` | 不动 | — | 默认不新增依赖（§6.3） |
| `tests/unit/*` | 扩展/新增 | 1.4.2 / 1.4.6a | 见 §6 |
| `README.md` | 更新 | 1.4.7 | 新交互说明、已知限制、验收结果；不得放真实账目截图 |

### 3.7 明确不新增的文件 / 依赖

| 不做 | 原因 |
|---|---|
| `src/stores/*`（Pinia） | 页面状态少，模块级 composable/provide 足够；引入依赖违反 AGENTS.md |
| 独立 Toast / ConfirmSheet / EmptyState / Skeleton / InlineError 组件文件 | 05 已定：反馈类走 `components.css` + App.vue，Sheet 统一 `BottomSheet`；避免多套玻璃层 |
| 图标库依赖 | 用内联 SVG（24pt 网格、1.7pt 描边）即可，避免打包体积与离线缓存膨胀 |
| 图表库 | 统计不做图表（决策 3） |
| `@vue/test-utils` / `jsdom` | 默认不加，条件与替代方案见 §6.3 |
| `src/styles/animations.css` | 动效 token 已在 tokens；组件内 `transition` 足够 |

---

## 4. 分阶段实施计划（Phase 1.4.x）

> 每阶段结束必须：`npm test` 全绿 + `npm run build` 通过 + 阶段验收全勾。除 1.4.6a 外，全部提交到集成分支（§9），不直接进 `main`。

### 1.4.0 · Tokens 入库与样式基线（0.5 天）

| 项 | 内容 |
|---|---|
| 目标 | 把设计 token 变成代码事实；建立后续样式分层的入口，不改任何现有视觉 |
| 涉及文件 | 新增 `src/styles/tokens.css`；修改 `src/styles/base.css`（仅追加 `@import './tokens.css';`）；`design/phase-1.3/tokens.css` 只读 |
| 前置依赖 | 无 |
| 验收 | - [ ] `src/styles/tokens.css` 与 `design/phase-1.3/tokens.css` 内容一致（含 v1.1 增补：`--cl-key-height` / `--cl-key-height-compact` / `--cl-button-height` / `--cl-radius-row-icon` / `--cl-toast-duration`；除文件头注释可保留原样）<br>- [ ] `git diff` 只含 2 个文件<br>- [ ] `npm test` 52 用例仍全绿；`npm run build` 通过<br>- [ ] DevTools 里 `getComputedStyle(document.documentElement).getPropertyValue('--cl-accent')` 返回 `#526B54`（浅色）<br>- [ ] 现有页面视觉无可见变化（截图对比） |
| 风险 | `@import` 顺序/路径错误导致整站样式丢失；旧变量与新 token 命名并存造成误用 |
| 回滚 | 删除 `tokens.css` + 移除一行 `@import`，无数据影响 |
| 产出 | 1 个 PR（可直接进 `main`，因为无行为变化） |

### 1.4.1 · 布局骨架、悬浮导航与 Sheet 容器（2–3 天）

| 项 | 内容 |
|---|---|
| 目标 | 把「壳」换成 B 方向：100dvh 单滚动容器、悬浮 TabBar、顶部胶囊、Sheet 容器与遮罩、Toast 容器；路由改为嵌套结构，记账页暂时仍渲染旧表单（允许半成品，仅在集成分支） |
| 涉及文件 | 重写 `src/App.vue`；修改 `src/main.ts`（嵌套路由 + 材质偏好调用位）；新增 `src/styles/reset.css`、`typography.css`、`layout.css`、`components.css`；新增 `src/components/AppTopBar.vue`、`MonthStepper.vue`、`AppTabBar.vue`、`BottomSheet.vue`；新增 `src/composables/useSolidMaterial.ts`（可后置到 1.4.5）；`base.css` 增加新层 `@import` |
| 前置依赖 | 1.4.0 |
| 验收 | - [ ] 底部导航为悬浮胶囊，距 Home Indicator ≥8pt；3 个 tab + 中央 FAB 实际可点盒 ≥44×44<br>- [ ] 390×844 / 430×932 / 375×812 三档无横向滚动（`document.documentElement.scrollWidth <= innerWidth`）<br>- [ ] 顶部品牌/月份胶囊不被刘海遮挡，位置随 `--cl-safe-top` 变化<br>- [ ] 从账本点 FAB 打开 Sheet：背景被压暗（无模糊），Sheet 顶为 `max(var(--cl-sheet-top), calc(var(--cl-safe-top) + var(--cl-space-9) + var(--cl-space-1)))`（390 档 99）；Esc/点遮罩可关；关闭后 `/record` 退回 `/`<br>- [ ] Sheet 打开时背景不滚动；关闭后恢复滚动<br>- [ ] 深色系统设置下壳层颜色自动切换（tokens，无需组件写媒体查询）<br>- [ ] `npm run build` 通过；旧页面（统计/设置）在新壳里仍可访问（允许样式未对齐） |
| 风险 | 嵌套路由导致 `/record` 直链异常；Sheet 焦点/滚动锁在 iOS 上不生效；`App.vue` 删除 record-mode 后旧记账页布局塌陷（预期，1.4.3b 修复） |
| 回滚 | revert 该 PR；新增组件未被页面引用，可安全丢弃 |
| 产出 | 1 个 PR（集成分支） |

### 1.4.2 · 12 个组件实现（3–4 天）

| 项 | 内容 |
|---|---|
| 目标 | 把 §3.3 的 12 个组件按 token 实现，组件本身不接路由/不碰数据（除类型） |
| 涉及文件 | `src/components/` 12 个 `.vue`；`src/styles/components.css`（反馈类）；如需补 token，按 §10 D-06 在 `src/styles/tokens.css` 追加并记录 |
| 前置依赖 | 1.4.1（`AppTopBar/AppTabBar/MonthStepper/BottomSheet` 已在 1.4.1 建骨，此时补完交互与样式） |
| 验收 | - [ ] 12 个文件均可被 `vue-tsc` 编译（`npm run build`）<br>- [ ] 每个组件在浅/深两套 token 下无写死颜色：§6.4 T4 输出为空<br>- [ ] 每个可点元素的**实际盒** ≥44×44（§6.4 T1）<br>- [ ] 金额节点 `font-variant-numeric: tabular-nums`（T6）<br>- [ ] `BottomSheet`：焦点陷阱、Esc、`aria-modal`、背景滚动锁、`dirty` 时 discard 确认<br>- [ ] 模糊元素只出现在 `AppTabBar/AppTopBar/MonthStepper`（T3） |
| 风险 | 组件接口与 05 文档不一致；早期过度抽象（如为通用性加太多 props） |
| 回滚 | 组件未被页面引用时删除文件即可；已引用则按页面回滚 |
| 产出 | 1 个 PR（集成分支）；PR 描述附组件清单 + props/emits 表 |

### 1.4.3 · 四个页面改造（4–6 天，拆 4 个小 PR）

#### 1.4.3a 账本页（M1）

| 项 | 内容 |
|---|---|
| 目标 | 用真实数据渲染 B 方向账本页，达到 **M1 可上真机** 的程度 |
| 涉及文件 | `src/views/LedgerView.vue`；`src/domain/date.ts`（新增 `shiftMonthKey` + 测试）；`src/styles/base.css`（删除账本页旧选择器：`.summary-card/.transaction-row/.day-group/.day-heading/.list-heading/.floating-add/.empty-state` 等） |
| 前置依赖 | 1.4.1、1.4.2 |
| 验收 | - [ ] 首屏（390×844）可见：品牌胶囊 + 月份步进器、34px「账本」标题（`--cl-large-title`）、HeroCard（本月支出 44px + 收入/结余）、按日分组列表（日期标题 + 当天合计）<br>- [ ] 375×812 同样可见以上信息，无截断/横向滚动<br>- [ ] HeroCard 无 `backdrop-filter`；模糊元素只有 TabBar + 2 胶囊（T2/T3）<br>- [ ] 点击行进入 `/record`（旧表单可临时），返回后列表还在、滚动位置不跳<br>- [ ] 空账本显示 `.cl-empty`（图形 + 说明 + 记一笔）<br>- [ ] 月份切换跨年正确（12 月 → 次年 1 月，`shiftMonthKey` 单测覆盖）<br>- [ ] 无 `?saved=1` 逻辑残留（`grep saved src/views/LedgerView.vue` 为 0）<br>- [ ] 删除入口不再出现在列表（`grep confirm src/views/LedgerView.vue` 为 0） |
| 风险 | 新标题/卡片高度导致首屏三个数字被挤到折叠下；日分组合计口径需与设计确认（§10 D-15） |
| 回滚 | revert 页面 PR；组件与壳保留 |
| 产出 | 1 个 PR（集成分支）→ **M1** |

#### 1.4.3b 记账 Sheet

| 项 | 内容 |
|---|---|
| 目标 | 记账/编辑改为 Sheet；金额键盘、分类、日期/备注、底部唯一保存、编辑删除确认全部到位；键盘与安全区真机可用 |
| 涉及文件 | `src/views/RecordView.vue`（重写）；`src/views/LedgerView.vue`（确保子 `RouterView` 挂载位）；`src/App.vue`（若滚动锁需要）；`base.css` 删除旧 record 样式 |
| 前置依赖 | 1.4.3a |
| 验收 | - [ ] `/record` 直链与站内打开都渲染为 Sheet，背景是真实账本<br>- [ ] 顶部只有「取消」与标题，**无保存**（决策 2）<br>- [ ] 底部只有 1 个主保存按钮；编辑态顶部右侧有删除（44×44、danger、需二次确认）<br>- [ ] 375×812：金额/分类/日期首屏可见；备注聚焦时键区隐藏、保存条上移贴键盘（`visualViewport`）、保存不被遮挡（06 §3.4）<br>- [ ] 输入框字号 ≥16px，聚焦页面不缩放（真机）<br>- [ ] 保存成功 → 回账本 + Toast「已保存」；失败 → Sheet 内错误文案（保存按钮恢复可用）<br>- [ ] 编辑态分类不存在/停用时可见提示（D12）<br>- [ ] 删除有 Sheet 确认，默认焦点「取消」，Esc 关闭 |
| 风险 | Sheet 内系统键盘与自定义键盘打架；iOS 键盘弹起时底部 fixed 被顶飞（需 §2.5 兜底）；`Teleport` 后过渡与焦点问题 |
| 回滚 | revert 该 PR，恢复旧 RecordView；路由改动一并回滚 |
| 产出 | 1 个 PR（集成分支） |

#### 1.4.3c 统计页

| 项 | 内容 |
|---|---|
| 目标 | HeroCard（含环形图）+ 排行卡；不做趋势图；月份切换与空态/错误态到位（06 §4） |
| 涉及文件 | `src/views/StatisticsView.vue`；`base.css` 删除 `.stats-summary/.panel/.rank-*/.progress-*` |
| 前置依赖 | 1.4.1、1.4.2 |
| 验收 | - [ ] 与账本页同一月份切换控件；跨年正确<br>- [ ] 汇总区为 1 张深绿材质卡（主卡不模糊），显示总支出/收入/结余<br>- [ ] 排行按金额降序；占比四舍五入总和允许 99–101%，不出现 NaN；排行行不可点（06 §4.4）<br>- [ ] 环形图用内联 SVG、与排行同源；无图表库依赖；无趋势/环比/时间序列<br>- [ ] 空月份显示空态；加载失败显示错误 + 重试 |
| 风险 | 信息密度低于原三列卡，用户扫读效率下降（真机评估） |
| 回滚 | revert |
| 产出 | 1 个 PR |

#### 1.4.3d 设置页

| 项 | 内容 |
|---|---|
| 目标 | 分组卡 + 恢复确认 Sheet + 下载/导出反馈 + 关于；为 1.4.6b 预留 P1 区 |
| 涉及文件 | `src/views/SettingsView.vue`；`base.css` 删除 `.settings-group/.setting-row/.restore-*` |
| 前置依赖 | 1.4.3c 或 1.4.1 + 1.4.2 |
| 验收 | - [ ] 恢复确认是 `BottomSheet`，无 `backdrop-filter`，默认焦点取消，Esc/下滑关闭<br>- [ ] 空备份需勾选；显示备份/当前账单数对比<br>- [ ] 备份/CSV 成功/失败有 Toast；失败文案可理解（「未生成」而非「已生成」）<br>- [ ] 文件名日期为本地日期（凌晨导出不倒退一天）<br>- [ ] 关于区显示版本（如仍硬编码，记入 1.4.7 待办） |
| 风险 | 与 1.4.6b 同文件二次改动 → 冲突；必须按 §9 顺序 |
| 回滚 | revert |
| 产出 | 1 个 PR → **M2** |

### 1.4.4 · 状态与极端场景（2–3 天）

| 项 | 内容 |
|---|---|
| 目标 | 六种状态与边界：空账本、保存成功、加载、错误、恢复中、备份为空；键盘/滚动/弹窗/安全区/离线 |
| 涉及文件 | 四个视图 + `src/styles/components.css` + `App.vue`（离线横幅，若采纳 D-09）+ `BottomSheet.vue`（busy/error 态）+ `src/main.ts`（DB 初始化失败页，06 L6） |
| 前置依赖 | 1.4.3a–d |
| 验收 | - [ ] 空账本：引导「记一笔」按钮可达且 ≥44pt；历史月无记录用「这个月还没有账单」+ [回到本月]，不复用全局空态文案（06 §2.4）<br>- [ ] 保存成功：Toast 出现 2s 消失，不依赖 URL<br>- [ ] 加载：本地数据不出现闪烁骨架（若出现，≤300ms 且不阻塞首屏结论）<br>- [ ] 错误：账本/统计加载失败显示错误 + 重试；删除/导出失败有反馈（不再静默）<br>- [ ] 恢复中：确认按钮 loading + 禁止重复提交 + 不可关闭 Sheet<br>- [ ] 备份为空：UI 阻断 + 勾选确认（保留现有语义）<br>- [ ] 键盘：备注输入不缩放、保存栏可用；分类网格在键盘态不被遮挡<br>- [ ] 滚动：长列表滚到底最后一行完整可见；Sheet 内滚动不与背景滚动串联<br>- [ ] 快速连点月份 5 次，最终显示最后选择的月份，旧请求结果被丢弃（06 §2.7 / §4.3 T7）<br>- [ ] 弹窗/Sheet：Esc、点遮罩、下滑三种关闭方式在 iOS 上均可用（下滑为可选）<br>- [ ] 安全区：三种尺寸 + 横屏（若支持）无遮挡<br>- [ ] 离线：断网重开应用壳与历史数据可用；若做离线提示，出现/消失正确（D-09） |
| 风险 | 状态组合爆炸；错误态需要 repository 层抛错路径（可用 DevTools 断网/关闭 DB 模拟） |
| 回滚 | revert |
| 产出 | 1 个 PR |

### 1.4.5 · 无障碍与降级（2 天）

| 项 | 内容 |
|---|---|
| 目标 | 对比度、焦点、语义、弱动效、降低透明度开关、玻璃降级、模糊面积复核 |
| 涉及文件 | `src/styles/tokens.css`（若需补 token）；`src/styles/reset.css`；`layout.css`；`components.css`；`SettingsView.vue`（开关）；`App.vue`/`main.ts`（应用 class、Toast `aria-live`）；`src/composables/useSolidMaterial.ts`；`index.html`（暗色 theme-color） |
| 前置依赖 | 1.4.3a–d、1.4.4 |
| 验收 | - [ ] 浅/深两套：所有正文/金额/按钮文字对比度 ≥4.5:1（大字号 ≥3:1），用 §7 方法实测 token 组合<br>- [ ] 所有可交互元素有 `:focus-visible` 2pt 绿色描边 + 2pt 偏移<br>- [ ] 语义：`<nav>`、`role="dialog" aria-modal`、`aria-live`、`aria-current`、表单 label 关联完整<br>- [ ] `prefers-reduced-motion: reduce` 下无位移动画/缩放（tokens 已置 0）<br>- [ ] 「降低透明度」开关把材质变实色（`html.cl-solid-material`），刷新后保持（localStorage）<br>- [ ] 不支持 `backdrop-filter` 的 UA 走 `@supports not` 兜底为 .96 不透明（代码走查）<br>- [ ] 真机掉帧时可启用 04-tokens §5.3 的 `.cl-perf-lite` 运行时降级（移除模糊、保留半透明），并复测<br>- [ ] 模糊面积实测 ≤25%（目标 ≈9.5%），正文/卡片背后无模糊（T2/T3）<br>- [ ] 05 §16 的 2 条 tokens v1.1 对比度修订（深色 on-accent 4.40:1、浅色 danger-on-danger-soft 4.26:1）已由设计关闭或登记为已知缺陷（§10 D-21；不得在验收中宣称全部达标）<br>- [ ] 无私有 API/UA 嗅探（T7）<br>- [ ] 系统「增大字体」下（1.35× 模拟）不截断、不重叠、无横向滚动 |
| 风险 | 深色玻璃对比度不足 → 需上调 token（设计变更）；应用内开关默认值争议（§10 D-10） |
| 回滚 | 开关为增量能力，可单独关闭；CSS 兜底不影响主路径 |
| 产出 | 1 个 PR |

### 1.4.6 · 数据安全 P1（独立分包，6–9 人日；按 07 §5 的 P0 → P1 → P2 → P4 拆子 PR）

> 方案以 [07-security-plan.md](07-security-plan.md)（1597 行，含 D5/D2/D3/D4 专项与 §6 验收清单）为准。07 已定：D2 用**独立安全库**（`caelum-ledger-safety`，不动主库 schema）；D3 走「导出能力阶梯 + 回读校验」；D5 的 CSP 只是基线、**换 origin 需用户拍板**；D4 的 deadline 是首次 schema 变更前。07 的 **P3（换 origin）不纳入 Phase 1.4**（见 §10 D-17）。

#### 1.4.6a 服务层（按 07 §5.1 拆 4 个子 PR，可独立进 `main`）

| 子步（07 阶段） | 目标 | 涉及文件（以 07 §2.6/§3.7/§4.7 定稿为准） | 验收（摘要，详版见 07 §6） |
|---|---|---|---|
| a-1 = **P0** D5-③ | production 注入 meta CSP + SRI 插件 + 零第三方审查 + README/设置页风险披露 | `vite.config.ts`（`transformIndexHtml` 插件，仅 build 注入）、`index.html`（构建注入）、`README.md`；**P0 不改 `src/`** | 07 §6.1：构建后 0 CSP 违规、SW/离线/深链正常、inline script 被拒、SRI 生效；不宣称「CSP 解决同源」 |
| a-2 = **P1** D2 | 安全快照 + 撤销 + 多标签刷新提示 | 新增 `src/services/safety-backup.ts`、`src/views/settings-restore.ts`、`src/services/storage-meta.ts`；改 `src/services/backup.ts`（一致读 + 编排 + `applyRestore`）、`src/repositories/db.ts`（仅导出 `DB_NAME`，**不改 schema**）；新增 `tests/unit/safety-backup.test.ts`、`tests/unit/settings-restore.test.ts`，扩展 `backup.test.ts` | 07 §6.2 + §2.8：fail-closed（快照写入并回读通过前不清主库）、最多 3 份/30 天、立即与刷新后撤销都可用且逐字段一致、主库仍 version(1)、恢复/撤销后其它标签页刷新提示、S1–S14 全绿 |
| a-3 = **P2** D3 | 导出能力阶梯 + 回读验证 + 备份状态行 | 新增 `src/services/export.ts`、`src/views/settings-export.ts`；改 `src/services/backup.ts`（移除无条件成功、`serializeBackup`/`sha256Hex`、`createBackup` 同事务）、`src/services/storage-meta.ts`（`lastExport`/`markVerified`）；新增 `tests/unit/export.test.ts`、`tests/unit/settings-export.test.ts` | 07 §6.3：iOS Safari + standalone 各 3 次可验证备份、取消分享显示「已取消」、无分享能力自动降级且状态不高于「已发起下载/已复制」、验证三态正确、文件名本地日期/延迟 revoke；E1–E13 全绿 |
| a-4 = **P4** D4 | 迁移基础设施 + v1 备份前向兼容 + 测试夹具 | 新增 `src/repositories/schema.ts`、`src/repositories/raw-dump.ts`、`src/services/backup-migrations.ts`、`src/views/StartupErrorView.vue`；改 `src/repositories/db.ts`（versionchange/blocked + ensureDefaults）、`src/services/backup.ts`（BACKUP_VERSION/信封/迁移链）、`src/main.ts`（启动序列）；新增 `tests/unit/migration.test.ts` + `tests/fixtures/backup/*.json` | 07 §6.4：v1 备份可导入、高版本被拒不写库、升级失败阻塞页 + raw dump、旧版打开新库阻塞、M1–M22 全绿；deadline = 首次 schema v2 前（可晚于 M3） |

| 项 | 内容 |
|---|---|
| 前置依赖 | 07 定稿（已具备）；P3 需用户对 07 DEC-1..4 拍板，另行排期 |
| 风险 | 07 §5.4：P1/P2 共用 `backup.ts` / `SettingsView.vue` **不能并行**；P0 与 P3 共用 `vite.config.ts`；无 iPhone 真机则 D3 不能验收、P3 不宜启动 |
| 回滚 | 4 个子 PR 独立 revert；安全库与主库隔离；P0 为构建期注入，revert 即回到无 CSP 构建 |
| 产出 | 4 个子 PR（直接进 `main`，需授权），顺序 P0 → P1 → P2 → P4；P1/P2 同一人顺序做 |

#### 1.4.6b 设置页集成（集成分支）

| 项 | 内容 |
|---|---|
| 目标 | 接入 07 的 4 个 UI 面：**备份状态行、ExportSheet、RestoreResultSheet（含撤销）、安全快照管理**；多标签刷新提示；全部落在 `SettingsView.vue` + `BottomSheet`，不新增页面 |
| 涉及文件 | `src/views/SettingsView.vue`（数据区 + 3 个 Sheet + 状态行）、`src/views/settings-restore.ts`、`src/views/settings-export.ts`、`App.vue` 的 `toast()`；`src/views/StartupErrorView.vue` 属 P4（若已在 1.4.6a 建好则复用） |
| 前置依赖 | 1.4.6a 的 P1/P2 + 1.4.3d |
| 验收 | - [ ] 设置页显示备份状态行（从未 / 待验证 / 已验证 / 超过 30 天）<br>- [ ] 恢复确认 Sheet 说明「先创建安全快照」，失败文案按 07 §2.5<br>- [ ] RestoreResultSheet 显示前后差异，可撤销（保留期内）；撤销链 ≤3 步<br>- [ ] 安全快照管理：列表 / 恢复 / 下载 / 删除（删除需确认）<br>- [ ] 恢复或撤销后其它标签页出现刷新提示（localStorage epoch）<br>- [ ] ExportSheet 通道与反馈符合 07 §6.3；CSV 标注「仅供查看，不能导入」<br>- [ ] 真机（iOS 18 + iOS 26/27 各一台）验证前**不得**宣称 D3 已修复 |
| 风险 | 与 1.4.3d 同文件冲突；ExportSheet / RestoreResultSheet 需要 05 的 BottomSheet 契约支持（variant 或 slot，见 §10 D-20 同类问题） |
| 回滚 | revert UI 集成，服务层与安全库保留 |
| 产出 | 1 个 PR（集成分支）→ 随 M3 发布 |

### 1.4.7 · 清理、构建与真机验收（2–3 天）

| 项 | 内容 |
|---|---|
| 目标 | 删除全部旧样式/死代码，完成构建与真机验收清单，准备发布 |
| 涉及文件 | `src/styles/base.css`（清空为 @import）；全仓 `grep` 死类名；`README.md`；`index.html`（若 theme-color 未做） |
| 前置依赖 | 1.4.4、1.4.5、1.4.6b |
| 验收 | - [ ] `base.css` 只剩 @import；旧类名引用为 0（`.summary-card/.transaction-row/.tabbar（旧）/.restore-backdrop` 等）<br>- [ ] 组件/视图中无裸 `font-size: Npx`（全部用 token 或 `.cl-*` 类）<br>- [ ] 无裸色值（T4 为空）<br>- [ ] `npm test` 全绿（预期 ≥52 + 新增）；`npm run build` 通过<br>- [ ] §7 验收矩阵 AC-01–AC-30 全部勾选（含真机结果回填）<br>- [ ] 发版检查：PWA 更新提示可点、更新后新 UI 生效、无白屏<br>- [ ] 验收截图使用演示数据，不含真实账目 |
| 风险 | 清理误删仍在用的类；真机问题导致返工 |
| 回滚 | 清理 PR 可单独 revert；发布回滚 = 发布上一个 tag（需授权） |
| 产出 | 1–2 个 PR（清理、修复）→ **M3 / 发布** |

---

## 5. 里程碑定义

### M1 · 第一个可验证里程碑（「能上 iPhone 看效果」）

> **定义**：在集成分支上，1.4.0 + 1.4.1 + 1.4.2（账本相关组件）+ 1.4.3a 完成，**账本页 + 悬浮导航 + 顶部胶囊**用真实 IndexedDB 数据跑起来，可以在 iPhone 12 上看真机效果。统计/设置/记账 Sheet 允许还是旧版或半成品。

| M1 验收（全部满足才算达到） | 方法 |
|---|---|
| 1. 本机 `npm run dev` 通过局域网 IP 在 iPhone 12 Safari 打开，账本页完整渲染 | Mac 与手机同一 Wi-Fi；iOS 地址栏输入 `http://<Mac-IP>:5173/caelum-ledger/` |
| 2. 真机看到：悬浮品牌胶囊 + 月份胶囊 + 34px 标题 + 深绿主卡（44px 金额）+ 按日分组卡 + 悬浮 TabBar + 中央 FAB | 目视 + 截图 |
| 3. 系统切深色，页面整体跟随，无白底黑字/黑底黑字 | iOS 设置 → 显示与亮度 |
| 4. 无横向滚动、无元素被刘海/Home Indicator 遮挡、滚到底最后一行不被 TabBar 挡住 | 目视 + §6.4 T5 |
| 5. 模糊只有 TabBar + 2 胶囊，主卡/正文无模糊；面积 ≤25% | §6.4 T2/T3（Safari 连接 Web Inspector 的 Console 执行） |
| 6. 月份前进/后退跨年正确，列表与汇总随之更新 | 手动点到 2027 年 1 月再回 2026 年 12 月 |
| 7. `npm test` + `npm run build` 在集成分支全绿 | CI 日志 / 本机 |

**M1 明确不包含**：记账 Sheet、统计/设置新 UI、无障碍开关、数据安全 P1、standalone 安装形态、性能门禁。M1 通过后才安排真机截图评审，避免在错误方向上加码。

> 真机限制说明：局域网 HTTP 不是安全上下文，**不能**在 M1 验证 PWA 安装/离线/SW（`README.md:31` 已说明）；standalone 与离线验收放到 M3 的 HTTPS 预览（`npm run build && npm run preview` 仍为 HTTP，需部署到 Pages 后才能验，故 M3 发布前必须经过一次预发/正式部署，需用户授权）。

### M2 · 四页设计完成（可内部评审）

- 1.4.3a–d 全部完成；四页在 390/430/375 三档 + 浅/深两套通过截图评审；
- 记账 Sheet 的完整链路（新增/编辑/删除确认/保存反馈）可走通；
- 空/错误/恢复中等状态有基本形态（1.4.4 前允许不完整）；
- 不包含：无障碍专项、数据安全 P1、性能门禁、真机全矩阵。

### M3 · 发布候选（可合并 main 并部署）

- 1.4.4/1.4.5 完成；1.4.6 至少完成 D2/D3/D5-③（D4 可在首次 schema 变更前补齐）；§7 矩阵 AC-01–AC-30 全绿（AC-29 的 D5 目标态若未拍板，按「决策已记录」判定）；
- 真机验收记录回填（设备、系统版本、截图）；
- `npm test` + `npm run build` 通过；发布 PR 合并后按现有 CI 部署，更新 PWA 后无回归；
- 数据安全 P1 的「已修复」结论必须有真机证据，否则只能写「已实现，待真机确认」。

---

## 6. 测试计划

### 6.1 现状测试盘点（7 文件 / 52 用例）

| 测试文件 | 用例数 | 已覆盖 | 与本次重设计的关系 | 缺口（具体到用例类型） |
|---|---:|---|---|---|
| `tests/unit/backup.test.ts` | 18 | 校验/覆盖恢复/round-trip/失败回滚/关库重开/空备份 | **数据安全 P1 主战场** | 无「恢复前安全备份」用例；无下载/分享兜底；无文件大小/数组上限/超长字段（D11）；无未来日期（D11）；无 v1→v2 迁移；无原子快照（D6）；无空备份后分类播种（D1） |
| `tests/unit/ledger.test.ts` | 6 | 播种、增改删、排序、totals、关库重开、非法金额/日期 | UI 不依赖，但边界需补 | 无月度边界（2 月/跨年/月末 31 日）；无 `categories()` 过滤停用分类断言；无同日多条排序稳定断言 |
| `tests/unit/record-save.test.ts` | 6 | 新建/编辑/ID 失败/保存失败/跳转失败/非 Error 异常 | 契约不改，应保持 | 无「保存成功但跳转失败」时是否给 Toast 的用例（若 1.4.3b 在视图层触发 toast，则无需新增） |
| `tests/unit/money.test.ts` | 8 | 解析/精度/零值/键盘/格式化 | 展示依赖 | 无大额千分位（如 `99999999999` 分）与负数余额格式化用例（`formatFen` 显示层） |
| `tests/unit/date.test.ts` | 3 | 本地日期/合法日期/未来日期 | 需要扩展 | **无 `monthLabel` 断言**；**无 `shiftMonthKey`**（新函数）；无闰年 2 月切换 |
| `tests/unit/id.test.ts` | 6 | UUID 生成与降级 | 无关 | 无需扩展 |
| `tests/unit/github-pages.test.ts` | 5 | 深链还原/查询串/hash | 无关（嵌套路由不改 URL） | 无未知路由兜底断言（D9，若本轮做 catch-all 需补） |

### 6.2 需要扩展 / 新增的单元测试

> 原则：**纯函数优先**。UI 重设计本身不应制造大量测试债；但新抽取的逻辑必须有测试。

| 文件 | 新增用例（建议） | 关联阶段 |
|---|---|---|
| `tests/unit/date.test.ts` | `shiftMonthKey('2026-12', 1) === '2027-01'`；`shiftMonthKey('2026-01', -1) === '2025-12'`；`shiftMonthKey('2026-03', 0)`；闰年 2 月；`monthLabel('2026-12') === '2026年12月'`；`monthLabel('2027-01')` | 1.4.3a |
| `tests/unit/money.test.ts` | `formatFen(123456789)` 的千分位与两位小数；负值余额 `formatFen(-1250)`（如决定显示负号）；`Number.MAX_SAFE_INTEGER` 内不出现浮点误差 | 1.4.3a |
| `tests/unit/ledger.test.ts` | 2 月/跨年/月末 31 日边界；停用分类被 `categories(type)` 过滤；同日多条按 `createdAt` 倒序 | 1.4.6a（回归保护） |
| `tests/unit/backup.test.ts` | 恢复前安全备份被调用（注入 spy，断言顺序：快照 → 校验 → 事务）；快照失败则恢复不执行；`createBackup` 在同一只读事务内；文件大小与条数上限；未来日期拒绝 | 1.4.6a |
| `tests/unit/safety-backup.test.ts`（新增） | 07 §2.7 的 S1–S14：快照先于主库 clear、失败中止、撤销逐字段一致、3 份/30 天淘汰、TTL、非法状态机转换、一致性读取 | 1.4.6a |
| `tests/unit/settings-restore.test.ts`（新增） | 恢复/撤销状态机纯函数：idle → confirming → snapshotting → applying → done/failed；快照失败分支 | 1.4.6a |
| `tests/unit/export.test.ts`（新增） | 07 §3.9 的 E1–E13：能力分类、分享取消/失败、降级、哈希稳定、回读校验 | 1.4.6a |
| `tests/unit/settings-export.test.ts`（新增） | 导出状态机：生成 → 分享/下载/复制 → 验证三态 | 1.4.6a |
| `tests/unit/migration.test.ts` + `tests/fixtures/backup/*.json`（新增） | 07 §4.8 的 M1–M22：v1 备份可导入、高版本拒绝、升级失败阻塞、raw dump、旧版打开新库阻塞 | 1.4.6a |
| `tests/unit/record-save.test.ts` | 若视图层加 「保存成功回调」：保存成功触发一次、保存失败不触发；跳转失败仍触发 | 1.4.3b（可选） |

**测试数量门槛**：每个阶段 PR 合并前 `npm test` 全绿；1.4.6a 后用例数应 ≥ 100（当前 52 + 07 的 S1–S14 / E1–E13 / M1–M22 / 状态机，按实际落地计）。

### 6.3 组件级测试决策（是否新增 `@vue/test-utils`）

| 方案 | 内容 | 成本 | 结论 |
|---|---|---|---|
| **A（推荐）不新增依赖** | 逻辑抽成纯函数（`record-save`/`date`/`download`/toast 状态机）用现有 Vitest + `fake-indexeddb` 测；组件靠真机 + DevTools 手工验收 | 0 依赖；成本在手工验收 | **Phase 1.4 采用 A** |
| B 新增 `@vue/test-utils` + `happy-dom`（或 `jsdom`） | 可断言 props/emits/禁用态/键盘事件/Sheet 焦点 | +2 devDeps；+测试配置（`vitest.config.ts` 或 `vite.config.ts` 的 test 字段）；CI 时间 +10–20s；无运行时体积 | 条件触发：**M3 后若同类 UI 回归出现 ≥2 次**，再单独提案；不得在本轮引入 |
| C 引入 Playwright / 浏览器 E2E | 可覆盖 Chromium/WebKit 近似 | +1 重依赖；WebKit 版本与 iOS Safari 仍不等价；维护成本高 | 本轮不推荐；真机验收不可被 E2E 替代 |

> 若选 B，必须满足 AGENTS.md 的「避免不必要依赖」可辩护理由：12 个组件 × 4 页的交互回归无法仅靠单元测试覆盖，且 `@vue/test-utils` 是 Vue 官方测试库、dev-only、不进入构建产物。提案需写明替代方案（A）与放弃理由，由维护者拍板。**本轮默认不写 `package.json`。**

### 6.4 手工 / 真机验收脚本（可复制）

在 Safari「开发」菜单连接 iPhone 后，于 Web Inspector Console 执行；或桌面 Chrome 设备模拟执行。

**T1 触控目标**
```js
const vis = el => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
[...document.querySelectorAll('a,button,input,select,textarea,[role="button"],[role="tab"]')]
  .filter(vis)
  .map(el => { const r = el.getBoundingClientRect(); return { label: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; })
  .filter(x => x.w < 44 || x.h < 44);
// 期望：[]（空数组）。例外：纯装饰图标不承载点击；若视觉小于 44，必须用实际 padding/min-height 扩展盒子
```

**T2 模糊面积（唯一事实来源：实际渲染）**
```js
const vw = innerWidth, vh = innerHeight;
const hits = [...document.querySelectorAll('*')].filter(el => {
  const s = getComputedStyle(el);
  const f = s.backdropFilter || s.webkitBackdropFilter;
  return f && f !== 'none';
});
const area = hits.reduce((sum, el) => { const r = el.getBoundingClientRect(); return sum + Math.max(0, r.width) * Math.max(0, r.height); }, 0);
console.log({ elements: hits.map(el => el.className || el.tagName), ratio: +(area / (vw * vh) * 100).toFixed(2) + '%' });
// 期望：elements 只含 TabBar + 2 个顶部胶囊；ratio <= 25（目标 ≈9.7）
```

**T3 正文/卡片背后无模糊（选择器白名单）**
```bash
grep -RIn "backdrop-filter" src/styles src/components src/views src/App.vue
# 期望：只命中 src/styles/tokens.css、layout.css 的 .cl-glass 定义，以及 AppTabBar/AppTopBar/MonthStepper 的 class 使用
```

**T4 无写死颜色 / 字号**
```bash
grep -RInE "#[0-9a-fA-F]{3,8}|rgba?\(" src/components src/views src/App.vue | grep -v "var(--cl-"
grep -RInE "font-size:\s*[0-9]+(px|rem)" src/components src/views src/App.vue
# 期望：两条都为空（颜色/字号全部来自 token/字阶类）
```

**T5 横向溢出 / 视口**
```js
console.log({ scrollWidth: document.documentElement.scrollWidth, innerWidth, overflow: document.documentElement.scrollWidth > innerWidth });
// 期望：overflow === false（390×844 / 430×932 / 375×812 各跑一次）
```

**T6 等宽数字**
```js
[...document.querySelectorAll('.cl-money, [data-money]')].map(el => getComputedStyle(el).fontVariantNumeric);
// 期望：全部包含 tabular-nums
```

**T7 无私有 API / UA 嗅探**
```bash
grep -RInE "userAgent|navigator\.vibrate|prefers-reduced-transparency|webkitdirectory" src
# 期望：为空。允许的 -webkit- 前缀：backdrop-filter、text-size-adjust、font-smoothing、tap-highlight-color
```

**T8 模糊性能（iPhone 12 + Web Inspector Timeline）**
1. 连接真机 → Timeline 录制 10s，滚动账本列表；
2. 期望 ≥55fps、无 >50ms 长任务；
3. 在 `<html>` 加 `cl-solid-material` 再录一次，若帧率差 >8fps，判定玻璃超预算，需降级（Sheet 已不模糊，只剩导航与胶囊，通常应达标）。

### 6.5 CI 与门禁

| 门禁 | 现状 | 目标 |
|---|---|---|
| push main 触发 test + build + deploy | 已有（`.github/workflows/deploy.yml:30-43`） | 保持 |
| PR 触发 test + build | **无**（workflow 仅 `push: branches: [main]`） | 建议 1.4.0 时给 workflow 加 `pull_request` 触发（需授权；属 CI 改动，不改产品代码） |
| 集成分支保护 | 无 | 集成分支上至少跑 `npm test && npm run build` |
| 发布前真机验收 | 无自动化 | 人工按 §7 回填记录 |

---

## 7. 验收矩阵（用户要求逐条映射）

> 状态列：**现状** = 已实现/部分实现（附证据）；**目标** = 本轮要达成。判定方法中的脚本见 §6.4。

### 7.1 视觉与主题

| ID | 验收项 | 现状 | 验收方法 | 判定标准 | 阶段 |
|---|---|---|---|---|---|
| AC-01 | 两套主题（浅/深）全量覆盖 | 部分（base.css 仅 1 处暗色块 + 组件局部覆盖） | iOS 切浅/深 + Chrome DevTools 模拟 `prefers-color-scheme`；T4 | 所有表面/文字/线/按钮均来自 token；无组件内暗色媒体查询；T4 为空 | 1.4.5 |
| AC-02 | 正文基准 17px | 否（正文 9–13px，`base.css:1`） | DevTools 检查 `.cl-body`/段落 computed font-size；T4 | 正文 =17px；承载信息文字 ≥13px（00-brief/05/06）；12px 仅字段标签与次要说明；11px 仅全大写英文角标 | 1.4.2 |
| AC-03 | 金额等宽数字、右对齐、千分位、两位小数 | 部分（`font-variant-numeric` 已有，但字号/对齐未统一） | T6 + 修改金额后截图对比竖列 | 所有金额 computed 含 `tabular-nums`；同列右对齐；千分位一致；不省略两位小数 | 1.4.2/1.4.3 |
| AC-04 | 触控目标 ≥44×44pt | 否（月份 31、键帽 43、删除按钮无最小尺寸） | T1 | T1 返回 `[]`（装饰性元素除外且不承载点击） | 1.4.2 |
| AC-05 | 无全屏玻璃化 / 正文背后无模糊 | 部分（TabBar 有 blur 18px；恢复弹窗 blur 2px） | T2/T3 | T3 白名单外为 0；正文/列表/卡片/Sheet/scrim 无 `backdrop-filter` | 1.4.5 |
| AC-06 | 单屏模糊面积 ≤25%（设计值 ≈9.5%，04-tokens §5.2） | 未度量 | T2 | ratio ≤25；目标 9–11 | 1.4.5 |
| AC-07 | 深绿主卡「半透明实色、不加模糊」 | 否（现有 summary-card 是浅绿实色） | 目视 + T2 | HeroCard 不在模糊元素列表；背景为 `--cl-material-green` | 1.4.3a |
| AC-08 | 首页按日分组 + 日期标题 + 当天合计 | 部分（按日分组已有，**无当天合计**，`LedgerView.vue:44`） | 造 3 天数据，检查每组标题行 | 每组显示日期 + 当天合计；金额格式同 AC-03 | 1.4.3a |
| AC-09 | 统计只保留分类排行 + 环形图汇总，不做趋势图 | 部分（排行已有；环形图原型有、代码无） | 目视 + `grep` | 无趋势图/环比/时间序列、无图表库；环形图与排行同源（06 §4） | 1.4.3c |

### 7.2 记账流程与单手可达

| ID | 验收项 | 现状 | 验收方法 | 判定标准 | 阶段 |
|---|---|---|---|---|---|
| AC-10 | 记账只有底部大保存，顶部无保存 | 部分（当前底部保存；B 原型 Sheet 头有保存，须按决策去掉） | 目视 + DOM 检查 | 页面只有 1 个「保存」主按钮，位于 Sheet 底部；顶部只有取消/标题 | 1.4.3b |
| AC-11 | 记账路径 ≤3 次点击（不含数字输入） | 是（FAB → 表单 → 保存） | 手测 | 从账本到保存成功 ≤3 次点击；分类/日期有默认值 | 1.4.3b |
| AC-12 | 主操作单手可达（390×844 y≥660；375×812 y≥630） | 部分（旧布局底部保存，但键帽/安全区不稳） | 真机单手 + `getBoundingClientRect().top` | 保存按钮 top ≥660（390×844）/ ≥630（375×812）；不被键盘遮挡到不可用 | 1.4.3b/1.4.4 |
| AC-13 | 键盘：输入不缩放、可完成保存 | 部分（输入 16px 已修，`RecordView.vue:169-170`；键盘与底部冲突未验证） | 真机聚焦备注/金额 | 聚焦不放大页面；备注键盘弹出时数字键盘隐藏；关闭键盘后可保存 | 1.4.3b |
| AC-14 | Sheet 行为：遮罩/安全区/关闭/焦点 | 否（当前无 Sheet） | 真机 + 键盘 | 打开顶边为 `max(sheet-top, safe-top+space-9+space-1)`（390 档 99）；底部贴安全区；Esc/点遮罩/取消均可关；焦点进入 Sheet 且关闭后回原按钮；背景不可滚动 | 1.4.3b/1.4.4 |
| AC-15 | 删除不用原生 `confirm()`，需二次确认 | 否（`LedgerView.vue:27`、`RecordView.vue:89`） | `grep "confirm(" src` + 手测 | 代码中无 `confirm(`/`alert(`；删除走 Sheet 确认，默认焦点取消 | 1.4.3b |
| AC-16 | 保存反馈不依赖 URL | 否（`?saved=1`，`RecordView.vue:80`、`LedgerView.vue:29-36`） | 保存后看 URL + Toast | URL 不出现 `saved=1`；Toast 出现且 2s 消失 | 1.4.3a/b |

### 7.3 设备与兼容

| ID | 验收项 | 现状 | 验收方法 | 判定标准 | 阶段 |
|---|---|---|---|---|---|
| AC-17 | 390×844（iPhone 12） | 部分 | Safari 真机 + DevTools | 无横向滚动；首屏三数字可见；无遮挡 | 1.4.3a/M1 |
| AC-18 | 430×932（Pro Max） | 部分 | DevTools 设备模拟 + 至少 1 台真机 | 边距/行高按 token 断点变化；无溢出 | 1.4.3/M2 |
| AC-19 | 375×812（紧凑档） | 部分 | DevTools + 真机（如有） | 不截断、不重叠；记账 Sheet 无需整页滚动即可保存 | 1.4.3/M2 |
| AC-20 | iOS 18 / 26 / 27 | 未验证 | 真机矩阵（至少 18 与 27 各一台；26 可借设备/模拟器） | 三档均能渲染；模糊/安全区/安装形态符合 §2.6；差异可解释 | M3 |
| AC-21 | 无私有 API；只用 CSS 能力检测 | 基本满足（仅标准前缀） | T7 + 代码评审 | 无 UA 嗅探；无振动 API；无 `prefers-reduced-transparency` 依赖；降级只用 `@supports`/`CSS.supports` | 1.4.5 |
| AC-22 | 玻璃降级可用 | 部分（仅 tabbar 有 backdrop-filter，无 @supports 兜底） | 代码走查 + DevTools 覆盖 | 不支持 blur 时回退 .96 不透明；应用内「降低透明度」可切实色且持久化 | 1.4.5 |
| AC-23 | 安全区（刘海/Home Indicator） | 部分（`App.vue:69,78-81`、`RecordView.vue:197` 已用 env） | 真机三态（Safari/standalone/键盘弹起） | 顶部/底部内容不被遮挡；TabBar 与 Home Indicator 间距 ≥8pt | 1.4.4/M3 |
| AC-24 | 离线（首屏无网络态、断网可用） | 部分（SW 已有；无离线提示） | 线上首访 → 飞行模式重开 | 应用壳与历史数据可用；首屏无「加载中」；若做提示则出现/消失正确 | 1.4.4/M3 |
| AC-25 | PWA standalone 形态 | 未真机验证 | 主屏幕添加后启动 | 安全区正确、无浏览器 chrome、更新提示可用 | M3 |
| AC-26 | 滚动（长列表/Sheet 内） | 部分 | 造 50+ 条数据；T5 | 滚到底最后一行完整；无嵌套滚动；无白屏 | 1.4.4 |

### 7.4 状态、无障碍与数据安全

| ID | 验收项 | 现状 | 验收方法 | 判定标准 | 阶段 |
|---|---|---|---|---|---|
| AC-27 | 四类状态齐备：空账本/加载/错误/保存成功（扩展：恢复中/备份为空/DB 初始化失败） | 部分（空态简版；加载无骨架；错误静默；恢复中有；备份为空有；初始化失败只有一行文本 `main.ts:19-22`） | 逐一构造：清空数据、断网/关 DB、保存、恢复、初始化 reject | 每个状态有专用视觉与下一步；无 `alert`；错误可重试；DB 初始化失败为 06 §2.4 L6 的全屏错误页 | 1.4.4 |
| AC-28 | 无障碍：焦点可见/语义/弱动效/增大字体 | 部分（弹窗有 aria-modal；无全局 focus-visible） | 键盘 Tab 走查 + VoiceOver + iOS 减弱动态效果/更大字体 | 焦点 2pt 描边；`nav/dialog/aria-live` 完整；reduced-motion 无位移动画；1.35× 字号不截断 | 1.4.5 |
| AC-29 | 数据安全 P1（D5-③/D2/D3/D4） | 4 条均未修复（01-audit C.2） | 按 07 §6 逐条验收 + 真机 | D2：fail-closed + 3 份/30 天 + 刷新后撤销 + 主库 version(1)；D3：真机 3 次可验证备份/取消分享/降级/验证三态；D4：M1–M22 全绿、v1 备份可导入；D5-③：CSP/SRI/零第三方 + 决策记录 | 1.4.6 |
| AC-30 | 构建与测试门禁 | 测试 52 全绿；构建本轮未跑 | `npm test`、`npm run build`、集成分支 CI | 全绿；无新增 TypeScript 错误；无新增依赖（除 §6.3 决策） | 每阶段 |

**判定口径补充**
- 对比度用 token 表中标定值（[00-brief.md](00-brief.md) §6.2/6.3）做基线，真机再用取色器抽查玻璃叠加后的最坏情况（导航下方滚动彩色内容时）。
- 「两套主题」验收不看截图好看，只看 T4 为空 + 所有 token 语义层在深色块被重新赋值（tokens 已保证，实现不得绕过）。
- 「无私有 API」允许的 `-webkit-` 前缀仅限：`backdrop-filter`、`text-size-adjust`、`font-smoothing`、`tap-highlight-color`；其余出现即不通过。

---

## 8. 风险清单

### 8.1 设计返工风险

| ID | 触发条件 | 影响 | 缓解 | 需决策人 |
|---|---|---|---|---|
| R-D1 | 工程师照抄 [directions.html](directions.html) 原型的 46px 金额/30px 标题（定稿 34）/9.5px tab 标签/26px 主卡模糊 | 与 tokens 冲突；模糊超预算；字号不达标 | **原型只作布局参考**；§10 D-03/D-05 的取值映射写进 PR 评审单 | 设计 |
| R-D2 | 「模糊面积」口径不一致（元素矩形 vs 实际模糊半径区域） | 验收争议 | 统一用 §6.4 T2（元素实际盒面积/视口），写进验收记录 | 设计 + 工程 |
| R-D3 | 375×812 紧凑档放不下「Hero + 2 行分类 + 键盘 + 保存」 | 记账需要滚动，违反「不允许表单滚动」 | 1.4.3b 前先做静态稿量高；压缩用 token 变量（键高/间距），不写死 | 设计 |
| R-D4 | 原型多处小字号（9.5–12.5px）；00-brief/05/06 要求信息文字 ≥13px，04-tokens §3 写 ≥12px | 无障碍不达标或视觉与原型不符 | §10 D-05 给出「按 tokens 字阶」的映射表；如确需例外，写成明确规范 | 设计 |
| R-D5 | 删除撤销/回到本月/离线提示被当成重设计的一部分 | 范围膨胀、延期 | 明确列入 §10 待决项，默认不做；需要则单独排期 | 产品 |
| R-D6 | 深色材质在 iOS 26/27 上对比度不足 | 需改 token，导致全站返工 | 1.4.5 用真机取色验证；不足只调 tokens 的 `--cl-glass-bg`/`--cl-material-green`，不改组件 | 设计 |

### 8.2 性能风险

| ID | 触发条件 | 影响 | 缓解 | 需决策人 |
|---|---|---|---|---|
| R-P1 | Sheet 打开 + 键盘 + 背景 TabBar 模糊同时存在 | iPhone 12 掉帧 | Sheet/scrim 不模糊（已定）；Sheet 打开时可给 TabBar 加 `.is-sheet-open` 暂停模糊/降低不透明度（允许） | 工程 |
| R-P2 | 列表滚动时每帧重采样玻璃 | 滚动卡顿 | 玻璃只用于固定位置元素（导航/胶囊）；不用 sticky 玻璃卡片；T8 实测 | 工程 |
| R-P3 | 进度条/卡片动画用 width/height | 触发布局 | 用 `transform: scaleX()` 或仅过渡 opacity/transform | 工程 |
| R-P4 | 月份列表 5000+ 条无虚拟化 | 首屏渲染慢 | 本轮不做虚拟化；文档标注「月数据通常 <500，超出为已知限制」；M3 记录实测 | 产品 |
| R-P5 | 玻璃背景色 + saturate 过度导致深色偏色 | 观感差 | 严格用 token 的 saturate/blur 值；不额外叠渐变 | 设计 |

### 8.3 兼容风险

| ID | 触发条件 | 影响 | 缓解 | 需决策人 |
|---|---|---|---|---|
| R-C1 | iOS 18 无 `@supports` 兜底路径未覆盖 | 老设备白字/透明 | tokens 已有 `@supports not` 分支；1.4.5 代码走查 + 真机（如有 iOS 18 设备） | 工程 |
| R-C2 | iOS 26 起「添加到主屏幕默认以 Web App 打开」 | 首次进入即 standalone，安全区/状态栏假设变化 | 所有布局按 standalone 优先设计；M3 专门验 standalone | 产品/工程 |
| R-C3 | `theme-color` 在 iOS 26/27 支持存疑（02-ios-compat #38） | 状态栏颜色不一致 | 不依赖 theme-color 传达品牌色；仍补暗色 meta（低风险） | 工程 |
| R-C4 | 系统「更大字体」导致标题/金额溢出 | 截断/重叠 | 1.35× 模拟验收；关键数字用 `clamp()` 或允许换行，不写死高度 | 设计/工程 |
| R-C5 | 键盘弹起时 fixed 底部元素被顶飞（02-ios-compat #34 待真机） | 无法保存 | 06 §3.4 已要求 `visualViewport` + 保存条上移；实现后真机复核，若仍失败再退 sticky + 安全区 | 工程 |
| R-C6 | 嵌套路由与 404.html 深链还原交互异常 | `/record` 直链 404 或空白 | M1 前手工测 `/record`、`/record?id=`、刷新、返回；`github-pages.ts` 不改 | 工程 |
| R-C7 | 离线/更新横幅与 Sheet/Toast 层级冲突 | 遮挡操作 | 用 tokens 的 z-index 层级；横幅不得高于 Sheet/Toast | 工程 |

### 8.4 数据风险

| ID | 触发条件 | 影响 | 缓解 | 需决策人 |
|---|---|---|---|---|
| R-X1 | 恢复前安全备份在 iOS 上下载失败（D2+D3 叠加） | 用户以为有安全网，实际没有 | 07 方案须给「下载失败 → 中止恢复」或「内存快照 + 会话内撤销」的明确选择；验收必须真机 | 产品 + 安全 |
| R-X2 | D4 引入 schema v2 但迁移不完整 | 老用户打不开库/导不进备份 | 迁移必须向后兼容 + 单测覆盖「旧库升级后数据仍在」；禁止 clear store | 工程 |
| R-X3 | 多标签页恢复后旧视图覆盖新数据（01-audit D7/M6） | 数据回写 | 本轮不做多标签同步；README/设置页写明「恢复后请刷新其他标签页」；可选的「数据纪元号」放下一阶段 | 产品 |
| R-X4 | CSP 阻断 Vite 内联脚本/Service Worker | 应用白屏/无法离线 | CSP 只在生产构建验证；按 07 方案用 meta 或构建注入；M3 前必须 preview 验证 | 工程 |
| R-X5 | 验收截图包含真实账目 | 隐私泄露 | 验收数据全部用演示数据；截图不入库；README 不贴明细 | 全员 |
| R-X6 | 删除确认改造引入「误删不可撤销」 | 数据丢失 | 本轮保留二次确认；撤销能力单独立项（§10 D-07）；删除前文案明确「无法恢复」 | 产品 |

---

## 9. 交付节奏与 PR 拆分

### 9.1 分支策略（重要）

| 轨道 | 分支 | 内容 | 何时合并 |
|---|---|---|---|
| 数据安全轨 | `feat/phase-1.4-data-safety` | 1.4.6a（P0 `vite.config.ts`/`index.html`；P1 `safety-backup.ts`/`storage-meta.ts`/`settings-restore.ts`/`backup.ts`/`db.ts`；P2 `export.ts`/`settings-export.ts`；P4 `schema.ts`/`raw-dump.ts`/`backup-migrations.ts`/`main.ts`/`StartupErrorView.vue` + tests） | 可**先于** UI 直接合 `main`（独立、可回滚，需授权） |
| UI 重设计轨 | `feat/phase-1.4-redesign`（集成） | 1.4.0–1.4.5、1.4.6b、1.4.7 | 四个页面 + 验收完成后，一次性 PR 合 `main`（需授权） |

理由：CI 在 push `main` 时**直接部署**（`.github/workflows/deploy.yml:3-6,47-56`）。若按页面逐个合 `main`，中间态（旧记账页 + 新壳/新账本页）会被部署到线上。集成分支可以把半成品留在分支上，M1/M2 通过 `npm run dev`/`preview` 验证。

### 9.2 PR 拆分表

| PR | 内容 | 主要文件 | 依赖 | 合并目标 | 可独立回滚 |
|---|---|---|---|---|---|
| PR-0 | 设计文档入库（含本文件） | `design/phase-1.3/` | 用户授权 | main | 是（仅文档） |
| PR-1 | Tokens 入库（1.4.0） | `tokens.css`、`base.css`（1 行 @import） | PR-0 | main（无行为变化） | 是 |
| PR-2 | 壳/导航/Sheet 容器（1.4.1） | `App.vue`、`main.ts`、styles 4 文件、4 个组件 | PR-1 | 集成分支 | 是 |
| PR-3 | 组件补全（1.4.2） | 其余 8 个组件 + `components.css` | PR-2 | 集成分支 | 是 |
| PR-4 | 账本页（1.4.3a）→ **M1** | `LedgerView.vue`、`date.ts`+测试 | PR-2/3 | 集成分支 | 是 |
| PR-5 | 记账 Sheet（1.4.3b） | `RecordView.vue`、`LedgerView.vue`（挂载位） | PR-4 | 集成分支 | 是 |
| PR-6 | 统计 + 设置（1.4.3c/d）→ **M2** | `StatisticsView.vue`、`SettingsView.vue` | PR-2/3 | 集成分支 | 是 |
| PR-7 | 状态与极端场景（1.4.4） | 四视图 + App + Sheet | PR-4/5/6 | 集成分支 | 是 |
| PR-8 | 无障碍与降级（1.4.5） | styles、`useSolidMaterial`、App、Settings、index.html | PR-7 | 集成分支 | 是 |
| PR-9 | 数据安全服务层（1.4.6a，按 07 §5.1 拆 4 个子 PR：P0 → P1 → P2 → P4） | P0：`vite.config.ts`/`index.html`；P1：`safety-backup.ts`/`storage-meta.ts`/`settings-restore.ts`/`backup.ts`/`db.ts`；P2：`export.ts`/`settings-export.ts`；P4：`schema.ts`/`raw-dump.ts`/`backup-migrations.ts`/`main.ts`/`StartupErrorView.vue`；测试与 fixtures | 07 §5 | main（独立） | 是 |
| PR-10 | 设置页集成（1.4.6b：状态行 + 3 个 Sheet + 快照管理） | `SettingsView.vue`、`App.vue`（toast） | PR-6 + PR-9 | 集成分支 | 是 |
| PR-11 | 清理 + 真机修复（1.4.7）→ **M3** | `base.css`、全仓清理、README | PR-8/10 | 集成分支 | 是 |
| PR-12 | 发布：集成分支 → main | 全部 | PR-11 + 授权 | main | 回滚 = revert merge + 重新部署 |

### 9.3 合并顺序与阻塞关系

```text
PR-0 ─► PR-1 ─► PR-2 ─► PR-3 ─► PR-4(M1) ─► PR-5 ─► PR-6(M2) ─► PR-7 ─► PR-8 ─► PR-11(M3) ─► PR-12
                              │
PR-9（独立，可随时插队合 main）─┴──────────────────────────────► PR-10（等 PR-6）
```

**必须拆开、不许合并的**
1. 数据安全 P1（服务层）与任何 UI PR —— 回滚粒度与审查人不同；
2. 四个页面 —— 单 PR 超过 ~800 行 diff 难审查，且 M1/M2 需要独立验证点；
3. 设计 token 与页面改造 —— token 先合，页面才能引用；
4. 清理 PR 与功能 PR —— 清理会删除旧类，混在功能 PR 里无法判断回归来源。

**可以一次 PR 的**
- 12 个组件中的纯展示组件可批量（PR-3）；
- 同页面的模板 + 该页旧样式删除（同一文件/同一决策）；
- `shiftMonthKey` + 单测 + 账本页调用（同一 PR-4）。

---

## 10. 待决事项与原型/文档差异（开工前必须拍板）

> 以下冲突均来自「原型 vs 已确认决策 vs tokens」三方不一致。**默认按本表推荐执行**；如产品/设计另定，必须在本文件或 05/06 文档中更新，不允许口头决定。

| ID | 议题 | 冲突/证据 | 推荐 | 需谁定 |
|---|---|---|---|---|
| D-01 | 统计页是否保留环形图 | 用户决策 3「统计只保留分类排行，不做趋势图」；06 §0.3/§4 将环形图定义为「排行的图形汇总，B 方向已确认的视觉元素」，与「不做趋势图」不矛盾 | **保留环形图**（06 定稿），必须与排行同源、不做任何时间序列；若用户坚持最严口径「只要排行」，去掉环形图不影响排行与数据 | 用户/产品（默认按 06） |
| D-02 | 记账 Sheet 顶部是否有保存 | 原型 Sheet 头有「保存」胶囊（`directions.html:347,856`）；用户决策 2「只有底部大保存按钮，顶部不放保存」 | **删头部保存**，头部只留「取消 + 标题」；保存唯一入口在底部 | 用户（已定，按用户） |
| D-03 | 深绿主卡是否模糊 | [03-directions.md](03-directions.md) 与原型：Hero 有 `blur(26px)`（`directions.html:269-270`）；tokens 注释「半透明实色，不加模糊」；用户决策 7 的 9.5% 只算导航+胶囊 | **主卡不加模糊**；否则模糊面积约 29% 超限（§2.6 计算） | 设计（按 tokens） |
| D-04 | 遮罩是否模糊 | 原型 `b-scrim` 有 `blur(3px)`（`directions.html:336`）；tokens「只压暗，不模糊」 | **不模糊**，只压暗 | 设计（按 tokens） |
| D-05 | 原型小字号如何处理 | 原型：tab 标签 9.5px、日标题 11.5px、行备注 12px、hero cap 12.5px；00-brief 写「信息文字 ≥13px」，04-tokens §3 写「≥12px」，05 §0.3/06 均按 **13px 信息下限** 修正 | 以 05/06 为准：正文 17 / 次要 15 / 说明 13；12 仅字段标签/次要说明；11 仅全大写英文角标；**tab 中文标签用 13（footnote）** | 设计确认 |
| D-06 | 键帽/主按钮高度怎么取 | tokens v1.1 已增补 `--cl-key-height: 48px`、`--cl-key-height-compact: 44px`、`--cl-button-height: 52px`（`tokens.css:231-236`，05 §14.1）；05 §0.3 定键高 48（紧凑 44），06 §3.1 的 390 预算按 44 画 | 组件直接用三个 token，不得派生/写死；键高 44 vs 48 的取档见 D-19 | 设计确认 |
| D-07 | 删除是否要「撤销」 | 00-brief D3 对策写「Sheet 确认 + 撤销」；但 01-audit M4 明确「无撤销/回收站」是缺失能力，做撤销需新状态管理（内存回滚或 schema 改） | 本轮**只做确认 Sheet，不做撤销**；删除入口在编辑态顶部右侧 44×44（06 §3.3 R2）。撤销单独立项（可内存回滚：保存被删行 10s 内 re-put，不改 schema） | 产品 |
| D-08 | 是否加「回到本月」 | 01-audit D8 建议；05 §2 / 06 §2.5 已定：月份中间标签在非当月时是可点的「回到本月」（44 高），当前月不可点 | 按 05/06 实现，不再另议 | 已定（05/06） |
| D-09 | 是否加离线提示 | 01-audit M8 缺失；设计原则「失败要能被理解」 | 建议本轮加**最小离线横幅**（`online/offline` 事件 + 无网络时提示「已离线，数据仍保存在本机」）；若加，纳入 1.4.4 验收 | 产品 |
| D-10 | 「降低透明度」默认档与持久化 | tokens 默认玻璃 .58；00-brief 要求「默认保守档 .92」；iOS 无 `prefers-reduced-transparency` | 默认用 tokens（.58），开关切 `cl-solid-material` 实色；持久化 localStorage；若真机对比度不足，上调 token（设计变更） | 设计 |
| D-11 | iOS 下载兜底方案 | 01-audit D3；iOS 不支持 File System Access API 的保存选择器；07 §3.5 给了能力阶梯、§3.6 给了「成功」验证方法 | 按 07：分享 → 文件选择器 → 下载 → 复制 的降级阶梯，+ 回读校验/哈希；**真机验证前不得宣称修复** | 安全/产品 |
| D-12 | 备注输入时自定义键盘怎么办 | 当前两者同屏会互相挤压（现状 `RecordView.vue:125-140`）；06 §3.4/R12 已定方案 | 备注聚焦时隐藏键区，保存条上移贴键盘（`visualViewport`），表单滚到聚焦字段；不用「金额输入后自动收起」替代 | 已定（06） |
| D-13 | 深色是否允许应用内手切 | 00-brief §10 明确「跟随系统，不提供手动切换」 | 保持跟随系统；仅新增「降低透明度」与（可选）「减少动效」开关 | 产品 |
| D-14 | 组件命名/12 个的最终清单 | 本文件 §3.3 已按 05 作者确认的命名与 props/emits 对齐 | **以 05 为准**；06 引用同一套；PR 评审时核对两文档一致 | 设计（05 作者） |
| D-15 | 日分组的「当天合计」口径 | 06 §2.3 已定：**只算支出**（不含收入、不是净额）；`spec.html` 在无支出时回退显示收入合计，与决策 4 冲突 | 按 06 实现：有支出显示支出合计；无支出不显示合计（不拿收入冒充） | 已定（06） |
| D-16 | 页面标题 30px 还是 34px | 04-tokens §3 要求 30px 并声称写入新 token `--cl-fs-page-title`；但 tokens.css **没有**该变量，05 §0.5 与 06 §1.2/§2.1 明确改用 `--cl-fs-large-title` 34/41/-0.9（与 brief §6.4 一致） | **以 05/06 为准：34px**，不新增 token、tokens.css 无需补；04-tokens 该段由设计侧回写修订 | 设计（05/06 作者） |
| D-17 | D5 换 origin 是否纳入 Phase 1.4 | 07 §1.7/§7.1：CSP 不能解决同源读写，换 origin 是唯一结构性方案；07 的 P3 需用户回复 DEC-1..4（换 origin 方案、新组织、legacy 仓库、换托管） | 本轮只做 **D5-③ 基线**（P0：构建注入 meta CSP + SRI + 零第三方 + 风险披露）；P3 与迁移向导单独立项，不阻塞 M3；若用户要求本轮迁，按 07 追加 1–3 人日 + 迁移窗口 | 用户/产品（07 DEC-1..4） |
| D-18 | Toast / 横幅能否用玻璃 | 04-tokens §5.1 把「Toast/横幅」列为悬浮玻璃允许元素；05 §1.1 明令禁止 Toast/Banner 使用任何 `backdrop-filter` | **按 05 禁止**：全站仅导航 + 2 胶囊共 3 处玻璃；Toast/Banner 用不透明/近不透明底 | 设计（05 作者） |
| D-19 | 键高 48 还是 44 | tokens 提供 `--cl-key-height`（48）与 `--cl-key-height-compact`（44）；05 §0.3 给 48（紧凑 44）；06 §3.1 用 44 做 390 预算（4×44 + 3×8 = 200），并据此推保存按钮 y ≥660 | **390/375 用 `--cl-key-height-compact`（44）保证保存可达；430 用 48**；最终以 1.4.3b 真机与 06 §3.7 验收项为准 | 设计确认取档规则 |
| D-20 | 统计页环形图的组件接口 | 06 §4 要求深绿主卡内含 104px 环形图；05 §4 HeroCard 的 props/结构没有 chart slot 或 stats variant | HeroCard 增加具名 slot `chart`（或 `variant="stats"`），统计页传入环形图；结构见 06 §4.1；需 05 补一节接口说明 | 设计（05/06 作者） |
| D-21 | tokens v1.1 的 2 条对比度修订 | 05 §16 标注：深色 `on-accent` 4.40:1、浅色 `danger-on-danger-soft` 4.26:1，均低于 4.5:1 | 不阻塞 1.4 排期，但 1.4.5 无障碍验收必须把它列为「已知缺陷」或由设计在 tokens v1.1 修复；不得在验收中宣称全部达标 | 设计 |

---

## 附录 A · 按文件的施工检查单（可直接贴到 issue）

```text
[ ] src/styles/tokens.css        复制 design/phase-1.3/tokens.css（不改数值；追加 token 需记录）
[ ] src/styles/reset.css         reset + focus-visible + reduced-motion 兜底 + 输入 16px 规则
[ ] src/styles/typography.css    .cl-large-title/.cl-headline/.cl-body/.cl-subhead/.cl-footnote/.cl-caption/.cl-caption-2/.cl-money*（页面标题 34px，见 D-16）
[ ] src/styles/layout.css        .cl-app/.cl-scroll/.cl-page/.cl-safe-*/.cl-material-green/.cl-tap/.cl-press/.cl-visually-hidden
[ ] src/styles/components.css    .cl-glass-float/.cl-glass-nav + .cl-empty/.cl-skeleton/.cl-inline-error/.cl-badge
[ ] src/styles/base.css          1.4.0 仅加 @import tokens；逐页删旧规则；1.4.7 只剩 @import
[ ] src/components/AppTopBar.vue         brand pill + slot month
[ ] src/components/MonthStepper.vue      month pill（44×44）
[ ] src/components/AppTabBar.vue         floating tabbar + FAB
[ ] src/components/HeroCard.vue          material green（no blur，44px money）
[ ] src/components/DayGroup.vue          day header + 当天合计 + card slot
[ ] src/components/TransactionRow.vue    row（edit；no delete）
[ ] src/components/SegmentedControl.vue  expense/income
[ ] src/components/CategoryGrid.vue      4 列 + inactiveId
[ ] src/components/AmountDisplay.vue     money + error + clear
[ ] src/components/NumberKeypad.vue      3×4 keypad
[ ] src/components/BottomSheet.vue       form/confirm（focus/scroll lock/safe area/dirty）
[ ] src/components/PrimaryButton.vue     primary/danger/loading/success/error
[ ] src/composables/useSolidMaterial.ts  localStorage + html.cl-solid-material
[ ] src/App.vue                          shell/scroll/tabbar/toast/offline+update banner；删 isRecord 与 record-mode
[ ] src/main.ts                          nested routes；mount 前应用材质偏好；保留 base.css 导入
[ ] src/views/LedgerView.vue             ledger page（M1）
[ ] src/views/RecordView.vue             record sheet（含删除确认）
[ ] src/views/StatisticsView.vue         stats（Hero + ranking，无 chart）
[ ] src/views/SettingsView.vue           settings（restore sheet + a11y switch + P1 integration）
[ ] src/domain/date.ts                   shiftMonthKey（+ 单测）
[ ] src/services/backup.ts               only data-safety PR：D2/D3/D4（一致读/编排/序列化/哈希/版本链）
[ ] src/services/safety-backup.ts         new：独立安全库 safety-backup（07 P1）
[ ] src/services/storage-meta.ts          new：lastExport/dataEpoch（07 P1/P2）
[ ] src/services/export.ts                new：export capabilities/share/hash（07 P2）
[ ] src/services/backup-migrations.ts     new：backup migration chain（07 P4）
[ ] src/repositories/schema.ts            new：DB_NAME/VERSION/STORES/MIGRATIONS（07 P4）
[ ] src/repositories/raw-dump.ts          new：raw dump（07 P4）
[ ] src/repositories/db.ts                only data-safety PR：DB_NAME export / migration skeleton / startup sequence
[ ] src/views/settings-restore.ts         new：restore/undo state machine（07 P1）
[ ] src/views/settings-export.ts          new：export state machine（07 P2）
[ ] src/views/StartupErrorView.vue        new：upgrade blocked page（07 P4）
[ ] index.html                           dark theme-color；CSP（07）
[ ] tests/unit/date.test.ts              shiftMonthKey/monthLabel/leap year
[ ] tests/unit/money.test.ts             thousands/negative/large amounts
[ ] tests/unit/backup.test.ts            safety-backup order/migration/limits/future date
[ ] tests/unit/download.test.ts          filename/path choice/failure result
[ ] README.md                            known limitations 与验收结论（不含真实数据）
```

## 附录 B · Token 引用速查与缺口

| 用途 | Token（来自 [tokens.css](tokens.css)） | 备注 |
|---|---|---|
| 正文 | `--cl-fs-body: 17px` / `--cl-lh-body: 24px` | 决策 5 的基准 |
| 金额（首屏） | `--cl-fs-money-xl: 44px` | 原型 46px 不使用 |
| 金额（列表） | `--cl-fs-money-m: 17px` | 原型 16px 不直接使用 |
| 等宽数字 | `--cl-num-variant: tabular-nums`、`--cl-num-feature: "tnum" 1` | 所有金额 |
| 最小触控 | `--cl-hit-min: 44px` | 可点实际盒 |
| 页面边距 | `--cl-page-gutter: 16/20/22px`（≤389 / ≥390 / ≥430） | 不写死 |
| 列表行高 | `--cl-row-height: 60/62/64px` | 对应断点 |
| 圆角 | `--cl-radius-md:16` / `lg:22` / `xl:26` / `sheet:30` | 原型 14/18/24 不直接使用 |
| 玻璃 | `--cl-glass-bg/border/sheen/shadow`、`--cl-blur-float: 26px`、`--cl-blur-nav: 20px`、`--cl-saturate: 180%` | 只给 3 类元素（05 §1.1）；Sheet/正文/Toast/Banner 禁止 |
| 深绿主卡 | `--cl-material-green`、`--cl-material-green-border/sheen` | 不加模糊 |
| 遮罩 | `--cl-scrim` | 只压暗 |
| Sheet | `--cl-sheet-top: 96px`、`--cl-radius-sheet: 30px`、`--cl-grabber-w/h` | 实际顶边 = `max(sheet-top, safe-top + space-9 + space-1)`（390 档 99，05 §0.4） |
| 动效 | `--cl-dur-press:120ms`、`--cl-dur-state:200ms`、`--cl-dur-view:320ms`、`--cl-dur-sheet:420ms`、`--cl-ease-*` | reduced-motion 下为 0 |
| 层级 | `--cl-z-nav:20`、`--cl-z-tabbar:40`、`--cl-z-scrim:45`、`--cl-z-sheet:50`、`--cl-z-toast:60` | 不要自定义 z-index |
| 安全区 | `--cl-safe-top/bottom/left/right` | 已带 env 兜底 |
| 断点 | `@media (min-width:390px)` / `430px` | tokens 已定义 token 变化 |

**tokens v1.1 组件级补充（05 §14.1，已写入 design/phase-1.3/tokens.css）**

| Token | 值 | 用途 |
|---|---:|---|
| `--cl-key-height` | 48px | 键帽（430 档） |
| `--cl-key-height-compact` | 44px | 键帽（390/375 档，见 D-19） |
| `--cl-button-height` | 52px | 主按钮/保存按钮 |
| `--cl-radius-row-icon` | 13px | 行图标圆角 |
| `--cl-toast-duration` | 2000ms | Toast 自动消失 |

> 1.4.0 复制 tokens 时必须包含以上 v1.1 增补；若源文件缺失，先回写 design tokens 再复制，禁止只在 `src/` 里加。30px 页面标题/键高派生等旧问题已由 05/06 与 v1.1 关闭（D-06/D-16/D-19）。

## 附录 C · 本轮证据与未验证项

**本机复核（2026-12-13，只读/无副作用操作）**

```text
$ git rev-parse --short HEAD
a5e3cac

$ git status --porcelain
?? design/phase-1.3/

$ npm test
✓ tests/unit/date.test.ts (3 tests)
✓ tests/unit/github-pages.test.ts (5 tests)
✓ tests/unit/record-save.test.ts (6 tests)
✓ tests/unit/id.test.ts (6 tests)
✓ tests/unit/money.test.ts (8 tests)
✓ tests/unit/ledger.test.ts (6 tests)
✓ tests/unit/backup.test.ts (18 tests)
Test Files  7 passed (7)
Tests       52 passed (52)
```

**本文件写入范围**：仅 `design/phase-1.3/08-handoff-plan.md`；未修改 `src/`、`tests/`、`package.json`、`vite.config.ts`、`index.html`、`public/` 或其他 design 文件；未安装依赖；未执行 git add/commit/push；未部署；未改 IndexedDB schema。

**未验证项（本文不冒充结论）**

| 项 | 状态 | 何时验证 |
|---|---|---|
| `npm run build` 当前基线 | 本轮未运行（避免写 `dist/`，且 `dist/` 已 gitignore） | 1.4.0 开工第一步 |
| iPhone 真机（iOS 18/26/27） | 未验证 | M1 / M3 |
| 主屏幕 Web App（standalone）与离线 | 未验证 | M3（需 HTTPS/部署授权） |
| 玻璃降级 `@supports` 在旧 WebView 的表现 | 未验证 | 1.4.5 代码走查 + 可用设备 |
| iOS 下载/分享兜底 | 未验证 | 1.4.6a 真机 |
| 数据安全 4 条 P1 的修复效果 | **未实现** | 1.4.6 |


