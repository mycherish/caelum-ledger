# 05 · 组件规范（12 个）

> **阶段**：Phase 1.3 设计定稿 · 方向 B「悬浮材质」（已由用户确认）
> **性质**：设计规范，可直接交付工程照做；**不是实现说明**。本轮不改 `src/`、不装依赖、不改 Dexie schema、不执行 git 操作。
> **token 版本**：v1.1（2026-12-13 修订）。相对 v1.0 的变化：① 深色 `--cl-accent-fill` #5F7A62 → **#567055**（按钮文字 4.40 → 5.08:1）；② 浅色 `--cl-danger` #A45C4F → **#9A4F43**（danger-soft 上 4.26 → 5.03:1）；③ 补齐 §14.1 的 8 个组件级 token。§16 第 1/2/7 项因此关闭。
> **唯一事实来源**：[@design/phase-1.3/tokens.css](tokens.css)。下文所有数值都写成 `var(--cl-*)`；括号里的 px 只是 token 在 1× 下的解析值，**实现时不得另写字面量**。
> **上游文档**：[00-brief.md](00-brief.md)（原则/IA）、[01-audit.md](01-audit.md)（现状与缺陷）、[02-ios-compat.md](02-ios-compat.md)（iOS 能力与降级）、[03-directions.md](03-directions.md)（方向 B）、[directions.html](directions.html)（可交互原型）。
> **下游文档**：`08-handoff-plan.md`（任务拆分）。文件名与 props/emits 以本文件 §0.2 为唯一口径，08 引用本文件即可。
> **已对齐**：12 个实现文件名与 props/emits 契约已与 08 作者确认，08 中标注「以 05 为准」；4 条 B 方向硬约束（Hero 不加模糊、Sheet/遮罩不模糊、记账无顶部保存、Hero 金额 44px）在 §0.5、§4、§11、§12 逐条落实。

---

## 0. 阅读说明

### 0.1 三条口径

| # | 口径 | 说明 |
|---|---|---|
| 1 | **token 唯一** | 颜色/字号/行高/字距/字重/间距/圆角/材质/动效/安全区一律引用 `--cl-*`。本文中出现的 `96×44` 这类数字是「token 的组合结果」（如 `--cl-space-6` + `--cl-space-3`），不是新常量。 |
| 2 | **区分现状与目标态** | 每个组件都有「现状判定」，标记 ✅ 已有 / ◐ 结构有但规格不符 / ○ 本设计新增，并给出 `file:line` 证据。**不得**把没有的能力写成已完成。 |
| 3 | **原型不是规范** | `directions.html` 是探索稿，4 处数值与 tokens 冲突时**以 tokens 为准**（见 §0.5）。 |

### 0.2 12 个组件总览 + 实现映射（与 08-handoff-plan.md 对齐）

| # | 规范组件 | 页面归属 | 材质 | 实现文件（`src/components/`） | 现状 |
|---|---|---|---|---|---|
| 1 | **FloatingHeader** | 账本 / 统计 / 设置 | 玻璃 ×2（仅允许项） | `AppTopBar.vue` + `MonthStepper.vue` | ◐ |
| 2 | **FloatingTabBar** | 全局（记账 Sheet 打开时 inert） | 玻璃 ×1（仅允许项） | `AppTabBar.vue` | ◐ |
| 3 | **HeroCard** | 账本（统计页复用同材质卡） | 深绿实体（**无模糊**） | `HeroCard.vue` | ◐ |
| 4 | **DayGroup** | 账本 | 无 | `DayGroup.vue` | ◐ |
| 5 | **TransactionRow** | 账本（DayGroup 内） | 无 | `TransactionRow.vue` | ◐ |
| 6 | **SegmentedControl** | 记账 Sheet | 无 | `SegmentedControl.vue` | ◐ |
| 7 | **CategoryGrid** | 记账 Sheet | 无 | `CategoryGrid.vue` | ◐ |
| 8 | **AmountDisplay** | 记账 Sheet | 无 | `AmountDisplay.vue` | ◐ |
| 9 | **Keypad** | 记账 Sheet 底部固定区 | 无 | `NumberKeypad.vue` | ◐ |
| 10 | **BottomSheet** | 记账 / 恢复确认 | 无（**Sheet 本体绝不玻璃**） | `BottomSheet.vue`（`variant="form"` / `variant="confirm"`） | ○ |
| 11 | **PrimaryButton** | 记账 Sheet 底部 / 空态 / 确认 Sheet | 无 | `PrimaryButton.vue` | ◐ |
| 12 | **Feedback** | 全局 + 页面内 | 无 | **不建 .vue**：EmptyState / Skeleton / InlineError 用 `src/styles/components.css` 的 class；Toast / OfflineBanner / UpdateBanner 在 `App.vue`（`provide/inject` 暴露 `toast()`） | ◐ |

> **共 12 个 .vue**：FloatingHeader 拆 2 个文件，Feedback 不建文件，正好 12。ConfirmSheet **不单建**，用 `BottomSheet variant="confirm"`；EmptyState / Toast **不单建**（控制文件数与模糊层注意力，也避免把状态组件做成第二套视觉语言）。

### 0.3 现状判定（只写有证据的事实）

| 组件 | 现状 | 证据 | 本次要做的 |
|---|---|---|---|
| FloatingHeader | **无悬浮胶囊**。顶部是 58pt 高的 `.topbar`（品牌 C + 「本地存储 · 私密账本」），非悬浮、无月份 | `src/App.vue:52`、`src/styles/base.css:1`（`.topbar{height:58px...}`） | 改为固定悬浮双胶囊；月份从页面标题行移到右上胶囊 |
| MonthStepper | 月份切换在页面标题行，左右按钮 **31×31**，低于 44 命中区 | `src/views/LedgerView.vue:40`、`src/views/StatisticsView.vue:14`、`src/styles/base.css:1`（`.month-switch{width:31px;height:31px}`） | 44×44 命中区 + 年份感 + 无障碍标签 |
| FloatingTabBar | **贴底** tabbar，3 个 `RouterLink` + 一个 `.add-tab`，图标是字符 `⌂ ◔ ⚙` | `src/App.vue:54-59` | 改悬浮胶囊（64 高、14 内缩）+ 54 的 FAB + 线性图标 |
| HeroCard | 浅绿底 `.summary-card`（`#e9eee6`），金额 36px、已开等宽数字 | `src/views/LedgerView.vue:41`、`src/styles/base.css:1`（`.summary-card{background:#e9eee6...}`、`.main-amount{font-size:36px;...font-variant-numeric:tabular-nums}`） | 改深绿材质卡（无模糊）+ 44px 主数字 + 收入/结余双胶囊 |
| DayGroup | 已按日分组，日头显示日期与「N 笔」，**没有当日支出合计** | `src/views/LedgerView.vue:19-23,44` | 加当日支出合计 + 卡片容器（半径 22） |
| TransactionRow | `article.transaction-row` 整行点击进编辑；行尾有 `×` 删除按钮（**无最小尺寸**） | `src/views/LedgerView.vue:44`、`src/styles/base.css:1`（`.transaction-row...`） | 删除入口移出列表行（**放进编辑态 Sheet 的顶部右侧**，远离拇指区 + 二次确认；不在拇指舒适区、也不与底部大保存按钮相邻），整行改 62 高按钮 + 13px 备注 + 金额对齐 |
| SegmentedControl | 存在类型切换，但只是两个文本按钮，无胶囊容器/选中白底 | `src/views/RecordView.vue:111-114,156-157` | 胶囊容器 + 白色选中滑块 + 44 命中区 |
| CategoryGrid | 已有 4 列分类网格与选中态；**标签 9px**（低于 13px 信息下限） | `src/views/RecordView.vue:122-124,163-166`（`.category-grid button small{font-size:9px}`） | 标签升到 13px；选中态 token 化；补停用分类/空/错误态 |
| AmountDisplay | 金额是 `div`（非输入框），38px，清空按钮 11px；错误 11px | `src/views/RecordView.vue:115-120,161,171` | 44px 等宽数字 + 四态（0/有效/超限/非法）+ 错误占位不跳版 |
| Keypad | 已有 3×4 键盘，键高 **42**，紧凑档 **38** | `src/views/RecordView.vue:133-138,202,206-209` | 键高 48（紧凑 44）+ 统一半径/按压 + 长按清空 |
| BottomSheet | **不存在**：记账是独立全屏路由；恢复确认是居中 `.restore-dialog`（带 blur 的遮罩） | `src/views/RecordView.vue:101-141`、`src/views/SettingsView.vue:97-120,134`（`backdrop-filter:blur(2px)`） | 新增通用 Sheet（form/confirm 两变体）；遮罩**只压暗不模糊**；<dialog> + 下滑关闭 + 键盘联动 |
| PrimaryButton | 已有绿色 `.primary-button`，保存后靠 URL query `?saved=1` 反馈 | `src/views/RecordView.vue:139,80`、`src/views/LedgerView.vue:31-35` | 统一 52 高/16 圆角/加载/成功/错误四态；反馈改 Toast + 行高亮，路由不带状态 |
| Feedback | 有 `.empty-state`、`.save-toast`（固定 140 底距）、`.update-banner`；无 Skeleton / OfflineBanner；InlineError 是页面内 11px 文案 | `src/views/LedgerView.vue:43,46,54`、`src/App.vue:60-65` | 统一六件套的尺寸/文案/出现条件/动效；修复更新条错误态无按钮（01-audit D8） |

> 结论：**12 个组件没有一个现状完全合规**；但 8 个已有可用结构（日期分组、分类网格、键盘输入流、金额解析、恢复校验与事务），本设计是「同一组件树 + token 重构」，不是推倒重写。

### 0.4 页面几何（390×844 基线，供所有组件对位）

> 安全区数值按 iPhone 12 常见值取 **safe-top 47 / safe-bottom 34**（工程估算，真机回填见 02-ios-compat §7 R1）。所有派生值都写成 token 公式，换机型自动重算。

| 量 | 公式 | 390×844 | 375×812 | 430×932 |
|---|---|---|---|---|
| 页面左右边距 | `var(--cl-page-gutter)` | 20 | 16 | 22 |
| 内容宽 | 屏宽 − 2×边距 | **350** | 343 | 386 |
| FloatingHeader 顶部 | `calc(var(--cl-safe-top) + var(--cl-space-2))` | 55 | 52 | 63 |
| FloatingHeader 高 | `var(--cl-nav-height)` | 44 | 44 | 44 |
| 页面内容上内边距 | `calc(var(--cl-safe-top) + var(--cl-space-2) + var(--cl-nav-height) + var(--cl-space-4))` | **115** | 108 | 127 |
| TabBar 距底 | `calc(var(--cl-tabbar-inset) + var(--cl-safe-bottom))` | **48** | 48 | 63 |
| TabBar 顶边距底 | `calc(var(--cl-tabbar-height) + var(--cl-tabbar-inset) + var(--cl-safe-bottom))` | 112 | 112 | 127 |
| 内容底部预留 | `calc(var(--cl-tabbar-height) + var(--cl-tabbar-inset) + var(--cl-safe-bottom) + var(--cl-space-3))` | **124** | 124 | 139 |
| Sheet 顶 | `max(var(--cl-sheet-top), calc(var(--cl-safe-top) + var(--cl-space-9) + var(--cl-space-1)))` | **99** | 96 | 111 |
| Toast / UpdateBanner 底距 | `calc(var(--cl-tabbar-height) + var(--cl-tabbar-inset) + var(--cl-safe-bottom) + var(--cl-space-2))` | **120** | 120 | 135 |

> 现状 `.app-shell` 的底部预留是硬编码 `100px`（`src/styles/base.css:1`），在悬浮 TabBar 下不够，会压住最后一条记录；实现时必须换成上表公式。

### 0.5 原型 → 定稿：4 处数值以 tokens 为准

| # | 原型（directions.html） | 定稿 | 原因 |
|---|---|---|---|
| 1 | 主数字 `46px / ls -2.2` | `--cl-fs-money-xl`（44 / 1.08 / -2） | token 是唯一字阶 |
| 2 | 页面标题 `30px` | `--cl-fs-large-title`（34 / 41 / -0.9） | 与 brief §6.4 一致 |
| 3 | 胶囊内按钮 `24×24` | 命中区 **44×44**（视觉图标 15） | brief D2 / 02 §6.3 的 44pt 硬线 |
| 4 | Sheet 遮罩 `backdrop-filter:blur(3px)` | **`var(--cl-scrim)` 纯压暗，无模糊** | 保证「正文背后不允许任何模糊」且模糊面积 ≤25%（见 §1.2 反例） |
| 5 | TabBar/胶囊 blur `26/18px` | TabBar `--cl-blur-nav`（20）、胶囊 `--cl-blur-float`（26） | tokens 已分两档；大面积用更小半径控制 iPhone 12 合成开销 |

---

## 1. 材质纪律（12 个组件的公共约束）

### 1.1 材质白名单 / 黑名单

| 判定 | 元素 | 允许的声明 | 说明 |
|---|---|---|---|
| ✅ 允许 | FloatingHeader · 品牌胶囊 | `background: var(--cl-glass-bg)`；`backdrop-filter: blur(var(--cl-blur-float)) saturate(var(--cl-saturate))`；`border: 1px solid var(--cl-glass-border)`；`box-shadow: var(--cl-glass-shadow), inset 0 1px 0 var(--cl-glass-sheen)` | 全站只有这 2 枚胶囊用大半径模糊 |
| ✅ 允许 | FloatingHeader · 月份胶囊 | 同上 | 同上 |
| ✅ 允许 | FloatingTabBar | `background: var(--cl-glass-bg)`；`backdrop-filter: blur(var(--cl-blur-nav)) saturate(var(--cl-saturate))`；`border: 1px solid var(--cl-glass-border)`；`box-shadow: var(--cl-glass-shadow), inset 0 1px 0 var(--cl-glass-sheen)` | 单层、固定面积、不随列表增长 |
| ✅ 允许（但**不是**玻璃） | HeroCard / 统计主卡 | `background: var(--cl-material-green)` + `border: 1px solid var(--cl-material-green-border)` + `inset 0 1px 0 var(--cl-material-green-sheen)` | 深绿半透明**实色**，**不加 backdrop-filter**（用户决策与 brief §6.6 都要求）；正文文字安全 |
| ⛔ 禁止 | BottomSheet 本体、Sheet 遮罩、卡片、列表行、日分组、分段控件、分类格、键帽、AmountDisplay、PrimaryButton、Toast、Banner、Skeleton、空态 | 任何 `backdrop-filter`、`filter`、`mix-blend-mode` | 正文背后不允许模糊；Sheet 内再套玻璃 = 双层玻璃，HIG 明确禁止且 iPhone 12 掉帧 |
| ⛔ 禁止 | FAB 上叠玻璃 | — | FAB 是**不透明** `--cl-accent-fill` 圆钮，叠在 TabBar 玻璃上但不透明，层数仍为 1 |
| ⛔ 禁止 | 全屏/主观测区 `backdrop-filter` | — | 会让模糊面积 >25%，直接违反验收 |

**实现方式（不要在每个组件里写 @supports）**：在 `src/styles/components.css` 只用两个 class 承载玻璃：

~~~css
.cl-glass-float, .cl-glass-nav {
  background: var(--cl-glass-bg);
  border: 1px solid var(--cl-glass-border);
  box-shadow: var(--cl-glass-shadow), inset 0 1px 0 var(--cl-glass-sheen);
  -webkit-backdrop-filter: blur(var(--cl-blur-float)) saturate(var(--cl-saturate));
  backdrop-filter: blur(var(--cl-blur-float)) saturate(var(--cl-saturate));
}
.cl-glass-nav {
  --cl-blur-float: var(--cl-blur-nav); /* 只覆盖模糊半径，颜色/描边/阴影沿用同一套 */
}
~~~

> tokens.css 已内置能力检测与「降低透明度」开关：`@supports not (...)` 时 `--cl-glass-bg` 自动升到 0.96；`html.cl-solid-material` 时变纯色。组件**不要**自己再写一份降级逻辑（否则两份规则会漂移）。

### 1.2 模糊面积核算（390×844 基准，硬上限 25%）

**计算口径**：玻璃容器的**外接圆角矩形**面积（保守，用于卡上限）；再给一列「可见模糊面积」= 扣掉内部完全不透明的 FAB（54 圆），用于对照 brief 的 9.5% 估算。

| 元素 | 尺寸 | 圆角 | 面积（圆角矩形） | 占屏比 | 备注 |
|---|---|---|---:|---:|---|
| FloatingHeader · 品牌胶囊 | 96 × 44 | 22（pill） | 3,809 px² | 1.16% | 96 = 8 + 24 + 8 + 44 + 12（token 组合，见 §2） |
| FloatingHeader · 月份胶囊 | 176 × 44 | 22（pill） | 7,329 px² | 2.23% | 176 = 44 + 80 + 44 + 8 |
| FloatingTabBar | 362 × 64 | 32（pill） | 22,289 px² | 6.77% | 362 = 390 − 2×14 |
| **合计（保守）** | — | — | **33,426 px²** | **10.16%** | 距 25% 上限还有 14.8pp 余量 |
| 扣除不透明 FAB（54 圆） | — | — | −2,290 px² | −0.70pp | FAB 完全不透明，视觉上不产生模糊 |
| **可见模糊面积** | — | — | **31,136 px²** | **9.46%** | 与 brief 的「约 9.5%」基本一致（差 0.04pp） |

| 设备 | 屏面积 | TabBar 玻璃 | 两枚胶囊 | 合计（保守） | 结论 |
|---|---:|---:|---:|---:|---|
| 375 × 812 | 304,500 | 21,329 | 11,137 | 32,466（**10.66%**） | ✅ |
| **390 × 844（基线）** | 329,160 | 22,289 | 11,137 | 33,426（**10.16%**） | ✅ |
| 430 × 932 | 400,760 | 24,849 | 11,137 | 35,986（**8.98%**） | ✅ |

**反例（必须写进 code review）**：若按原型给 Sheet 遮罩加 `blur(3px)`，打开记账 Sheet 时可见遮罩 ≈ 390×99 = 38,610 px²（11.73pp），合计冲到 **21.9%**——虽然仍 <25%，但**直接违反**「正文背后不允许任何模糊」和「正文卡片近不透明」两条产品决策。所以遮罩只有 `background: var(--cl-scrim)`，一个 filter 都不许有。

### 1.3 触控命中区核查表（全部 ≥44×44，或写明通过 padding / ::after 扩展）

| # | 可点击元素 | 视觉尺寸 | 实际命中区 | 达标方式 | 状态 |
|---|---|---|---:|---|---|
| 1 | 品牌胶囊（回首页） | 96×44 | **96×44** | 容器本身即命中 | ✅ |
| 2 | 月份「‹」/「›」 | 图标 15 | **44×44** | 按钮透明扩展 44，胶囊高 44 不越界 | ✅ |
| 2b | 月份标签（非当前月 → 回到本月） | 80×44 | **80×44** | 标签本身即 44 高按钮 | ✅ |
| 3 | Tab 项（账本/统计/设置） | 图标 24 + 标签 18 | **94×64** | 项撑满 TabBar 高 | ✅ |
| 4 | FAB 记一笔 | 54×54 | **54×54** | `--cl-fab-size` | ✅ |
| 5 | TransactionRow | 350×62 | **350×62** | 整行 `<button>` | ✅ |
| 6 | SegmentedControl 段 | 高 36 | **171×44** | 按钮 `::after{inset:-4px 0}` 扩展，容器 44 不增高 | ✅ |
| 7 | CategoryGrid 格 | 81×66 | **81×66** | 格自身 ≥44 | ✅ |
| 8 | Keypad 数字/小数点 | 111×48 | **111×48** | 键高 = `--cl-space-9` | ✅ |
| 9 | 退格 ⌫ | 111×48 | **111×48** | 同上 | ✅ |
| 10 | 金额「清空」 | 文字 13 | **44×44** | 绝对定位 44 命中盒（视觉靠右上） | ✅ |
| 11 | PrimaryButton | 350×52 | **350×52** | `calc(var(--cl-space-9) + var(--cl-space-1))` | ✅ |
| 12 | Sheet「取消」 | 文字 15 | **44×44**（min-width 44） | padding 横向扩展 | ✅ |
| 13 | Sheet 抓手（下滑关闭） | 36×5 | **88×44** | 外套 44 高拖拽区 | ✅ |
| 14 | 确认 Sheet 两按钮 | 167×52 | **167×52** | 同 PrimaryButton 高 | ✅ |
| 15 | 恢复复选框 | 16×16 | **≥44 高整行 label** | `<label>` 包住文字，整行可点 | ✅ |
| 16 | 空态主按钮 | ≥160×52 | **≥160×52** | 同 PrimaryButton | ✅ |
| 17 | UpdateBanner「立即更新」/「×」 | 文字 13 / 图标 16 | **≥44×44** | min-height/min-width 44 | ✅ |
| 18 | OfflineBanner 关闭 | 图标 16 | **44×44** | padding 扩展 | ✅ |
| 19 | Toast | — | 不可点 | 无交互，不参与命中区 | — |

**相邻间距**：Keypad 键距 8、CategoryGrid 格距 8、Segmented 段间 0（同一容器内、由容器 padding 分隔）、Sheet 底部按钮距 8（`--cl-space-2`，brief 要求 ≥8）。破坏性操作（删除/清空）一律**不在**拇指舒适区或需二次确认。

### 1.4 公共规则（12 个组件共享，后面不再重复）

| 项 | 规则 |
|---|---|
| 按压 | `--cl-dur-press`（120ms）`--cl-ease-press`；离散控件 `transform: scale(var(--cl-press-scale))`，文字行只换背景不缩放；`:active` 在 touchstart 即生效（用 `:active` 而不是 `click`） |
| 状态切换 | `--cl-dur-state`（200ms）`--cl-ease-standard` |
| 视图/页面 | `--cl-dur-view`（320ms）；Sheet 打开 `--cl-dur-sheet`（420ms）`--cl-ease-sheet` |
| 弱动效 | `prefers-reduced-motion: reduce` 时 tokens 已把时长归零、`--cl-press-scale:1`；组件只需保证「不写死 duration」，不要自己写 `transition: .2s` |
| 焦点 | `:focus-visible` 2px 实线 `var(--cl-accent)` + 2px 偏移；在 `overflow:hidden` 的卡片/胶囊内改为偏移 −2（环画在内部）；强调按钮上改用 `var(--cl-paper-0)` 描边（保证在绿色上可见） |
| 点击去抖 | 所有按钮 `touch-action: manipulation`、`-webkit-tap-highlight-color: transparent`；提交类按钮进入 loading 后 400ms 内忽略重复触发 |
| 金额 | 一律 `font-variant-numeric: var(--cl-num-variant)` + `font-feature-settings: var(--cl-num-feature)`（class `.cl-money`），2 位小数、千分位逗号、右对齐；**不得**用浮点做存储或中间计算 |
| 信息字号下限 | 承载信息的文字 ≥ `--cl-fs-footnote`（13px）；`--cl-fs-caption-2`（11px）**只用于全大写英文角标**，不得用于中文/金额/状态 |
| 文本不截断 | 行高用 `min-height` 而不是 `height`；为系统放大字体预留 1.35× 空间；中文标签 `text-overflow: ellipsis` 仅在备注行允许（且 `title`/`aria-label` 给全文） |
| 对比度 | 正文 ≥4.5:1；大字号（≥18.66px 粗体或 ≥24px）≥3:1；深色主按钮的已知 token 偏差见 §5 |
| 安全区 | 顶部用 `--cl-safe-top`、底部用 `--cl-safe-bottom`；横向 `max(var(--cl-page-gutter), var(--cl-safe-left/right))`（横屏） |
| 降级 | 玻璃只用 §1.1 的两个 class；「降低透明度」只认 `html.cl-solid-material`（iOS 无 `prefers-reduced-transparency`）；任何组件不得检测 UA/版本号 |

---

## 2. 组件 1 · FloatingHeader（悬浮顶栏）

### 2.1 用途

替代传统 44pt 贴边导航条：左上**品牌胶囊**（C + CAELUM）与右上**月份胶囊**（‹ 2026年12月 ›）固定悬浮在内容之上，不占文档流高度。用户随时知道「这是哪个月、这本账是谁的」，同时把顶部空间让给 Large Title 与主卡。月份胶囊内含 MonthStepper 的两个 44×44 命中区；点击中间月份标签可「回到本月」。

### 2.2 结构（DOM 层级）

~~~html
<!-- 固定定位，不占流；容器不吃事件，只有两枚胶囊接事件 -->
<header class="cl-float-header" aria-label="账本顶部导航">
  <a class="cl-brand-pill cl-glass-float" href="/" aria-label="Caelum Ledger 首页">
    <span class="cl-brand-mark" aria-hidden="true">C</span>
    <span class="cl-brand-word" aria-hidden="true">CAELUM</span>
  </a>

  <div class="cl-month-pill cl-glass-float" role="group" aria-label="月份切换">
    <button class="cl-month-arrow" type="button" aria-label="上个月">‹</button>
    <button class="cl-month-label" type="button" aria-label="2026年12月，当前月" aria-live="polite">2026年12月</button>
    <button class="cl-month-arrow" type="button" aria-label="下个月">›</button>
  </div>
</header>
~~~

> MonthStepper 是独立组件（`MonthStepper.vue`），在 AppTopBar 的 `slot="month"` 中渲染；**品牌胶囊没有独立组件**，避免为 96×44 的元素多开一个文件。月份标签当前月时仍是 `button`（保证 44 高、可聚焦、可回到本月），但 `aria-disabled="true"` 且无操作。

### 2.3 尺寸速查表

| 部位 | 尺寸 | token 依据 |
|---|---|---|
| header 容器 | 固定；左右 `--cl-page-gutter`；top `calc(var(--cl-safe-top) + var(--cl-space-2))`；高 44 | `--cl-nav-height` |
| 品牌胶囊 | **96 × 44**，radius pill，padding 8 / 12，gap 8 | `--cl-space-2`、`--cl-space-3`、`--cl-radius-pill` |
| 品牌标记 | 24 × 24，radius 8，字号 15 衬线 | `--cl-space-6`、`--cl-radius-xs` |
| 品牌字标 | 11 / 14 / 700 / +0.3，全大写 | `--cl-fs-caption-2`、`--cl-lh-caption-2`、`--cl-ls-caption-2` |
| 月份胶囊 | **176 × 44**，radius pill，padding-inline 4 | `--cl-space-1`、`--cl-radius-pill` |
| 月份箭头按钮 | **44 × 44**（视觉图标 15，radius pill） | `--cl-hit-min` |
| 月份标签 | 80 × 44，15 / 20 / 600，tabular-nums | `--cl-fs-subhead`、`--cl-lh-subhead`、`--cl-num-variant` |
| 两胶囊间距 | 由 `justify-content: space-between` 自然撑开；390 宽时中间留白 78 | 350 − 96 − 176 = 78；内容宽不足时先压缩品牌字标（不低于 44） |

> 375 紧凑档：品牌字标保留（44 宽），月份标签用 15px 不变；若字体放大导致月份胶囊 >176，允许月份标签省略年份显示「12月」（`aria-label` 仍读完整年份），胶囊宽度自适应但不小于 160。

### 2.4 视觉（浅色 / 深色）

| 属性 | 浅色 | 深色 | token |
|---|---|---|---|
| 胶囊底色 | rgba(255,255,255,.58) | rgba(34,38,33,.58) | `--cl-glass-bg` |
| 描边 | rgba(255,255,255,.72) | rgba(255,255,255,.11) | `--cl-glass-border` |
| 顶部内高光 | rgba(255,255,255,.72) | rgba(255,255,255,.14) | `--cl-glass-sheen` |
| 投影 | 0 18px 44px -18px rgba(18,28,20,.55) | 0 18px 44px -18px rgba(0,0,0,.8) | `--cl-glass-shadow` |
| 模糊 | blur(26px) saturate(180%) | 同左 | `--cl-blur-float`、`--cl-saturate` |
| 品牌字标 | #1C1F1A（15.5:1） | #ECEEE8（14:1） | `--cl-text-1` |
| 月份文字 | #1C1F1A | #ECEEE8 | `--cl-text-1` |
| 箭头图标 | #3A3E36 | #C9CDC3 | `--cl-text-2` |
| 品牌标记底/字 | #526B54 / #F6F6F3（5.4:1） | #5F7A62 / #F4F8F1（4.4:1，标记属 logotype，不受文本阈值约束） | `--cl-accent`/`--cl-on-accent`（深色用 `--cl-accent-fill`） |
| 非当前月的指示 | 标签后 4×4 圆点 `--cl-accent` + 胶囊描边 `--cl-accent-soft-border` | 同左（深色为浅苔绿） | `--cl-accent`、`--cl-accent-soft-border` |

**复合背景对比度实测（估算）**：浅色玻璃叠在页面米白上，月份文字 15.5:1；当深绿主卡滚到胶囊下方时，玻璃复合背景约 #AEB7AF，`--cl-text-1` 仍有 **8.1:1**、`--cl-text-2` 有 **5.3:1**；深色叠主卡时分别 **9.5:1 / 6.8:1**。均 ≥4.5:1，但真机需取色复核（02 §6.2）。

### 2.5 全部状态

| 状态 | 触发 | 表现 | 备注 |
|---|---|---|---|
| 默认 | 任意页面 | 两枚玻璃胶囊；当前月无圆点、月份标签 `aria-disabled="true"` | — |
| 按压 | 手指按下箭头 / 品牌 / 月份标签 | 目标 44×44 圆底变 `--cl-fill-1`，图标/文字切 `--cl-text-1`，`scale(.96)` 120ms | 仅按下瞬间，不改变胶囊外层 |
| 选中 | 非当前月 | 月份胶囊描边变 `--cl-accent-soft-border`，标签后出现 4px 绿点；标签 aria-label 变「2026年11月，非当前月，回到本月」 | 「选中」= 非本月浏览态，不是控件选中 |
| 禁用 | 月份加载中 | 两个箭头 `disabled` + `aria-busy="true"`，图标降为 `--cl-text-disabled`；品牌仍可点 | 加载完成即恢复；**不**永久禁用「下个月」（允许浏览未来月，空月显示 EmptyState 文案） |
| 加载 | 切月请求进行中 | 月份标签文字 `opacity:.6`，无 spinner（避免顶栏跳动）；>300ms 仍未返回则显示 2px 宽 `--cl-accent` 进度条贴在胶囊下沿 | 本地 IndexedDB 通常 <50ms，此态很少出现 |
| 错误 | 月份数据读取失败 | 月份标签变「加载失败」，`--cl-danger`、44 高，`role="status"`；箭头恢复可点；点击标签触发重试 | 不弹 alert；不阻塞页面其余内容 |
| 空 | 不适用 | 顶栏永远有当前月，不存空态；空账本只影响页面主体 | — |

### 2.6 交互与动效

- 切月：点击箭头 → `update:modelValue` 立即更新（不做乐观动画），新月份标签 120ms 淡入（`--cl-dur-press`）；**不做左右滑动转场**，避免与页面内容抢动效。
- 回本月：点击月份标签 → 直接跳到 `localDate()` 所在月；当前月时无响应（不抖动、不提示）。
- 品牌：`<a href="/">` 默认导航；已在首页时点击滚动到顶部（`scrollTo({top:0, behavior: reduced ? 'auto' : 'smooth'})`），不重新加载。
- 滚动：顶栏**保持固定、不收缩**（不同于 iOS 大标题导航）；不监听滚动位置，零滚动开销。
- 触觉不可用（iOS 无 Vibration API），不做「震动」验收项；反馈靠按压色 + 月份淡入。

### 2.7 无障碍

- 语义：`<header aria-label="账本顶部导航">`；月份三段用 `role="group" aria-label="月份切换"`；品牌是链接、月份标签/箭头是按钮。
- 朗读：月份标签 `aria-live="polite"`，切月后读出「2026年11月」；非当前月补充「回到本月」；箭头 `aria-label` 完整（「上个月」「下个月」），不用「‹ ›」符号。
- 焦点：品牌 → 上个月 → 月份标签 → 下个月，四个焦点站；焦点环 2px `--cl-accent`、偏移 2；玻璃上的焦点环在胶囊外，不被 `overflow:hidden` 裁掉（胶囊不用 overflow hidden）。
- 对比度：见 2.4，全部 ≥4.5:1（文字）/≥3:1（图标）。
- 字号放大：品牌字标可隐藏（保留 C 标记与 `aria-label`），月份标签最宽占满剩余空间；不许截断月份文字（用省略年份兜底）。

### 2.8 键盘与安全区

| 项 | 规则 |
|---|---|
| 固定定位 | `position: fixed; inset-block-start: calc(var(--cl-safe-top) + var(--cl-space-2)); left/right: var(--cl-page-gutter); z-index: var(--cl-z-nav)` |
| 不吃事件 | 容器 `pointer-events: none`；两枚胶囊 `pointer-events: auto`，否则会挡住页面滚动 |
| 安全区 | 顶部 `--cl-safe-top`；横屏左右 `max(var(--cl-page-gutter), var(--cl-safe-left/right))`；**不**给顶栏加背景，避免变成第二条导航条 |
| 物理键盘 | Tab 顺序如上；Enter/Space 触发；无输入框，不涉及系统键盘 |
| 与其他层 | 记账 Sheet 打开时被遮罩压暗（`--cl-scrim`），DOM 上 `inert` + `aria-hidden="true"`；Toast/Banner 不得盖住顶栏（见 Feedback 位置规则） |

### 2.9 降级行为

| 场景 | 行为 |
|---|---|
| `backdrop-filter` 不支持 | tokens 的 `--cl-glass-bg` 自动升到 0.96 不透明；组件**无需改代码**，边框/阴影/高光保留，视觉上变「实色胶囊」 |
| 应用内「降低透明度」开（`html.cl-solid-material`） | `--cl-glass-bg` 变纯色 `#FFFFFF` / `#1E211D`；仍保留 1px 描边 + 阴影以维持浮层关系 |
| `prefers-reduced-motion` | 切月淡入 120ms → 0ms；按压 scale 1；滚动到顶部用 auto |
| 低性能设备 | 不提供额外开关（避免设置项膨胀）；玻璃面积本身已压到 10.16%，无 Sheet 时全站只有这 2 枚 + TabBar |

### 2.10 验收项

- [ ] 390×844：品牌胶囊 96×44、月份胶囊 176×44，顶部距 55，左右各 20；两胶囊不重叠，中间留白 ≥70。
- [ ] 375×812 / 430×932：不溢出、不换行；月份文字不截断（或按规则省略年份且 aria-label 完整）。
- [ ] 月份「‹/›」命中区实测 44×44（Web Inspector 选中 box 量），点击不误触中间标签。
- [ ] 当前月时月份标签无圆点、aria-disabled=true、点击无反应；切到上月后出现圆点与「回到本月」朗读。
- [ ] 品牌胶囊返回首页；已在首页时滚动到顶。
- [ ] 玻璃在浅/深色下均有 1px 内高光、外投影；正文滚到胶囊下方时月份文字对比度 ≥4.5:1（真机取色）。
- [ ] 关闭 blur（应用内开关）后，两胶囊变实色且仍有清晰边界，无布局位移。
- [ ] 顶栏下方内容可正常滚动（容器不吃事件）；Tab 顺序为 品牌 → 上月 → 月份 → 下月。

---

## 3. 组件 2 · FloatingTabBar（悬浮胶囊导航）

### 3.1 用途

底部主导航：账本 / 统计 / 设置 三个目的地 + 中央「记一笔」FAB。悬浮在内容之上，左右各留 14、离底部安全区 14；玻璃只出现在这一层，且是全站面积最大的一块玻璃（6.77%）。

### 3.2 结构（DOM 层级）

~~~html
<nav class="cl-tabbar cl-glass-nav" aria-label="主导航">
  <a class="cl-tab" href="/" aria-current="page">
    <svg class="cl-tab-icon" aria-hidden="true">…</svg><span>账本</span>
  </a>
  <a class="cl-tab" href="/statistics">
    <svg class="cl-tab-icon" aria-hidden="true">…</svg><span>统计</span>
  </a>
  <button class="cl-fab" type="button" aria-label="记一笔">
    <svg aria-hidden="true">＋</svg>
  </button>
  <a class="cl-tab" href="/settings">
    <svg class="cl-tab-icon" aria-hidden="true">…</svg><span>设置</span>
  </a>
</nav>
<div class="cl-tabbar-fade" aria-hidden="true"></div>
~~~

> 四项等宽（3 个 `flex:1` + FAB 固定 54），FAB 落在第 3 格，因此它的中心比导航容器几何中心**右移约 39pt**。这是原型定稿布局：3 个 tab 等宽、FAB 在拇指弧线内；若强行几何居中，需要第 4 个目的地（本阶段没有）。08 排期时不要再改布局。

### 3.3 尺寸速查表

| 部位 | 尺寸 | token 依据 |
|---|---|---|
| 胶囊 | **362 × 64**；左右 `--cl-tabbar-inset`；底 `calc(var(--cl-tabbar-inset) + var(--cl-safe-bottom))`；radius 32 | `--cl-tabbar-height`、`--cl-tabbar-inset`、`--cl-safe-bottom` |
| 内边距 | 左右 8（`--cl-space-2`），上下 0 | — |
| Tab 项 | 94 × 64（整格可点）；图标 24 + 间隔 4 + 标签 18 | `--cl-space-6`、`--cl-space-1`、`--cl-fs-footnote`/`--cl-lh-footnote` |
| 图标 | 24 × 24，线性 1.7pt 描边，24 网格 | `--cl-space-6`（尺寸）；描边为图标资产规格 |
| 标签 | 13 / 18 / 500；选中 600 | `--cl-fs-footnote`、`--cl-lh-footnote`、`--cl-weight-semibold` |
| FAB | **54 × 54**，radius pill，margin-inline 4 | `--cl-fab-size`、`--cl-space-1` |
| 底部渐隐 | 全宽 × 124 高，透明 → `--cl-bg` 78%，无模糊 | 内容底部预留公式（§0.4） |

### 3.4 视觉（浅色 / 深色）

| 属性 | 浅色 | 深色 | token |
|---|---|---|---|
| 胶囊底 | rgba(255,255,255,.58) | rgba(34,38,33,.58) | `--cl-glass-bg` |
| 描边 / 高光 / 投影 | 同 FloatingHeader | 同左 | `--cl-glass-border`、`--cl-glass-sheen`、`--cl-glass-shadow` |
| 模糊 | blur(20px) saturate(180%) | 同左 | `--cl-blur-nav`、`--cl-saturate` |
| 未选中 | 图标/标签 #6E7367（玻璃上 4.8:1） | #8F9587（5.3:1） | `--cl-text-4` |
| 选中 | #526B54（5.4:1） | #A9C0A1（9.2:1） | `--cl-accent` |
| FAB 底 / 图形 | #526B54 / #F6F6F3 | #5F7A62 / #F4F8F1 | `--cl-accent-fill`、`--cl-on-accent` |
| FAB 内高光 | rgba(255,255,255,.28) | rgba(255,255,255,.16) | 无独立 token，用 `--cl-material-green-sheen`（.18）替代：浅色略弱但一致 |
| 底部渐隐 | 透明 → #F6F6F3 | 透明 → #151714 | `--cl-bg` |

> FAB 是**不透明实色**，不是玻璃：它叠在 TabBar 玻璃上不构成「玻璃叠玻璃」，也不计入模糊面积。

### 3.5 全部状态

| 状态 | 触发 | 表现 |
|---|---|---|
| 默认 | 首页 / 统计 / 设置 | 三项未选中项为 `--cl-text-4`，FAB 绿色 |
| 按压 | 按下 tab / FAB | tab：背景 `--cl-fill-1` 圆角 22，图标变 `--cl-text-1`，120ms；FAB：底色 `--cl-accent-fill-pressed` + `scale(var(--cl-press-scale))`，松开回弹 |
| 选中 | 当前路由 | 图标与标签 `--cl-accent`、标签字重 600、`aria-current="page"`；**不做**滑动指示条（避免持续重绘玻璃层） |
| 禁用 | 记账 Sheet 打开 / 保存中 | 整条 `inert` + `aria-hidden="true"` + `opacity:.6`；FAB 单独 `disabled`（保存中）时降为 `--cl-text-disabled` 底 |
| 加载 | 不适用 | 导航路由切换由页面骨架承担，TabBar 无加载态（不做 spinner） |
| 错误 | 不适用 | 导航不承载数据错误；页面错误由 Feedback 承担 |
| 空 | 空账本 | `showFab=false`，FAB 隐藏，空态主按钮承担「记一笔」（与现状 App.vue:12 的 `showAddTab` 逻辑一致，避免两个同等主操作） |

### 3.6 交互与动效

- 切 tab：路由切换即时；选中色 200ms（`--cl-dur-state`）过渡，图标不做缩放。
- FAB：按下 120ms 反馈；点击 → 打开记账 Sheet（420ms `--cl-dur-sheet`）。Sheet 打开期间 TabBar 立即 inert，不参与点击/焦点。
- 页面转场：若启用 View Transition（iOS 18+），TabBar 作为共享元素保持不动；未启用时内容区 320ms 淡入（`--cl-dur-view`）。
- 滚动：TabBar 不随滚动隐藏/收缩（避免用户找不到导航），但列表滚动时玻璃层会持续重采样，**这是全站最贵的一块**——所以 blur 用 20 而不是 26。

### 3.7 无障碍

- `<nav aria-label="主导航">`；当前项 `aria-current="page"`；FAB 是 `<button>` 而不是第 4 个 tab（它触发模态，不切换页面）。
- 图标 `aria-hidden="true"`，可读文字只有「账本/统计/设置」；FAB 有 `aria-label="记一笔"`。
- 命中：每项 94×64、FAB 54×54，均 ≥44；相邻项之间无间隙但各自占满整格（不会误触）。
- 焦点：3 个 tab + FAB 四个焦点站；焦点环 2px `--cl-accent`、偏移 −2（在胶囊内），保证不被胶囊圆角裁切。
- 对比度：未选中 4.8:1 / 选中 5.4:1（浅色）、5.3:1 / 9.2:1（深色）。

### 3.8 键盘与安全区

| 项 | 规则 |
|---|---|
| 定位 | `position: fixed; left/right: var(--cl-tabbar-inset); bottom: calc(var(--cl-tabbar-inset) + var(--cl-safe-bottom)); height: var(--cl-tabbar-height); z-index: var(--cl-z-tabbar)` |
| 安全区 | 与 Home Indicator 至少留 14（`--cl-tabbar-inset`）；页面内容底部预留 124（§0.4），保证最后一行可滚到 TabBar 之上 |
| 键盘 | 记账 Sheet 打开时隐藏/禁用；系统键盘（备注/日期）弹出时 Sheet 上移，TabBar 仍被 Sheet 遮罩覆盖，不参与布局 |
| 横屏 | 左右改用 `max(var(--cl-tabbar-inset), var(--cl-safe-left/right))`；宽度自适应 |
| 滚动穿透 | 胶囊自身 `overscroll-behavior: contain`；点击胶囊空白处不滚动页面（FAB 与 tab 之外的区域不接事件） |

### 3.9 降级行为

- 无 `backdrop-filter` / 降低透明度：胶囊变实色（.96 白 / #1E211D），底部渐隐保留（它只是渐变，不是模糊）。
- 弱动效：切 tab 色变即时（200ms→0），FAB 无缩放。
- 低性能：不额外降级（面积已定）；若真机压测（02 §5.1）证明掉帧，优先把 `--cl-blur-nav` 降到 12px，而不是取消整个玻璃（保层次）。

### 3.10 验收项

- [ ] 390×844：胶囊 362×64，左右 14、底部 48；内容最后一行可滚到胶囊上方（底部预留 124）。
- [ ] 375×812 / 430×932：胶囊宽度自适应、不溢出；FAB 不压住两侧文字。
- [ ] 三个 tab 选中态正确（图标+文字变绿、600 字重、aria-current）；无多余指示条。
- [ ] FAB 54×54，点击打开记账 Sheet；空账本时 FAB 隐藏且空态主按钮可用。
- [ ] 记账 Sheet 打开时 TabBar 不可点、不可 Tab 聚焦；关闭后焦点回到 FAB。
- [ ] 关闭 blur 后为实色胶囊；底部渐隐含在内容之上、不遮挡文字（z-index 低于胶囊）。
- [ ] FAB 与 TabBar 之间无「玻璃叠玻璃」；FAB 无 backdrop-filter（代码审查项）。

---

## 4. 组件 3 · HeroCard（深绿主卡）

### 4.1 用途

首屏唯一的大面积绿色实体：本月支出主数字 + 收入/结余双胶囊。它回答「这月花了多少、还剩多少」，是 S2 场景（地铁上单手翻账）的第一落点。**不加模糊**——深绿是半透明实色 + 内高光，正文永远坐在实体上。

### 4.2 结构（DOM 层级）

~~~html
<section class="cl-hero" aria-labelledby="cl-hero-cap">
  <p class="cl-hero-cap" id="cl-hero-cap">本月支出</p>
  <p class="cl-hero-amount cl-money" aria-label="本月支出 3,333.50 元">
    <span class="cl-hero-currency" aria-hidden="true">¥</span><span aria-hidden="true">3,333.50</span>
  </p>
  <dl class="cl-hero-chips">
    <div class="cl-chip">
      <dt>收入</dt><dd class="cl-money">¥12,800.00</dd>
    </div>
    <div class="cl-chip">
      <dt>结余</dt><dd class="cl-money">¥9,466.50</dd>
    </div>
  </dl>
</section>
~~~

### 4.3 尺寸速查表

| 部位 | 尺寸 | token 依据 |
|---|---|---|
| 卡片 | 350 × **180**；左右 `--cl-page-gutter`；上边距 16；radius 26 | `--cl-radius-xl`、`--cl-space-4` |
| 内边距 | 20 / 20 / 16 | `--cl-space-5`、`--cl-space-4` |
| 标签 | 13 / 18 / 600 | `--cl-fs-footnote`、`--cl-lh-footnote` |
| 主数字 | **44 / 1.08 / -2 / 700**，tabular-nums | `--cl-fs-money-xl`、`--cl-lh-money-xl`、`--cl-ls-money-xl` |
| 货币符号 | 22 / 28 / 600，与数字间距 4 | `--cl-fs-title-2`、`--cl-lh-title-2`、`--cl-space-1` |
| 双胶囊 | 每个 151 × 58；gap 8；上边距 16；radius 16；padding 8 / 12 | `--cl-space-2`、`--cl-space-3`、`--cl-radius-md` |
| 胶囊标签 / 金额 | 13 / 18；17 / 22 / 600 | `--cl-fs-footnote`、`--cl-fs-money-m`/`--cl-lh-money-m` |

> 高度校验：20 + 18 + 4 + 48 + 16 + 58 + 16 = 180。**用 `min-height: 180px` 而不是 `height`**，字号放大时允许长高，不裁切。

### 4.4 视觉（浅色 / 深色）

| 属性 | 浅色 | 深色 | token |
|---|---|---|---|
| 卡底 | rgba(62,84,65,.90) | rgba(74,98,78,.62) | `--cl-material-green` |
| 描边 | rgba(255,255,255,.16) | rgba(255,255,255,.13) | `--cl-material-green-border` |
| 顶部内高光 | rgba(255,255,255,.18) | rgba(255,255,255,.14) | `--cl-material-green-sheen` |
| 投影 | 0 18px 44px -16px rgba(20,24,18,.32) | 0 18px 44px -16px rgba(0,0,0,.70) | `--cl-shadow-3` |
| 模糊 | **无**（禁止 `backdrop-filter`） | **无** | — |
| 标签 / 主数字 / 胶囊金额 | #F7F8F4（5.99:1） | #F7F8F4（9.42:1） | `--cl-text-on-material` |
| 胶囊描边 | 1px `--cl-material-green-border`，**透明底** | 同左 | 不引入新 alpha 值 |
| 收入金额 | 不单独着色（同一奶油色） | 同左 | 绿卡上再叠绿会低于 3:1，禁止 |
| 结余为负 | 数字前加「−」，仍用 `--cl-text-on-material` | 同左 | 深绿上红字对比不足，禁止 |

> `--cl-text-on-material-2`（74% 白）在浅色材质上实测 **4.15:1**，**只允许**用于非文字装饰（分隔线/图标），不得用于 13px 标签；强调「收入/结余」差异靠字重（600）而不是降透明度。
>
> 深色材质 rgba(74,98,78,.62) 叠在 #151714 上有效底色约 #3E4538；浅色 rgba(62,84,65,.90) 叠米白约 #506453。以上对比度按复合底色计算。

### 4.5 全部状态

| 状态 | 触发 | 表现 |
|---|---|---|
| 默认 | 本月有数据 | 深绿材质卡 + 主数字 + 两个胶囊 |
| 按压 | 不适用 | 卡片非交互；内部无按钮（空态 CTA 不放进卡里） |
| 选中 | 不适用 | — |
| 禁用 | 不适用 | — |
| 加载 | 首屏读取 >120ms | 同尺寸骨架：卡底 `--cl-fill-1`，三段灰条（18/48/58 高），`aria-busy="true"`；数据到达后 200ms 淡入，**不**做数字滚动 |
| 错误 | 读取失败 | 卡改 `--cl-fill-1` 底 + `--cl-line-strong` 描边；标签「本月数据读取失败」`--cl-text-2`；下方 44 高「重试」文字按钮（`--cl-accent`）；尺寸不变 |
| 空 | 本月 0 笔 | 显示 ¥0.00 + 收入/结余 ¥0.00；**不隐藏卡片**（首屏仍需给结论），主卡下方由 EmptyState 承担引导 |

### 4.6 交互与动效

- 无点击、无手势；不参与焦点顺序。
- 数据刷新：数字 120ms 淡入（`--cl-dur-press`），不做 count-up（会干扰扫读，也违反「安静」原则）。
- 空账本 → 记第一笔成功后：Hero 数字从 0.00 过渡到新值 200ms（`--cl-dur-state`），同时新分组行 200ms 高亮。
- `prefers-reduced-motion`：所有淡入 0ms。

### 4.7 无障碍

- `<section aria-labelledby>`；主数字 `aria-label="本月支出 3,333.50 元"`，内部符号/数字 `aria-hidden`（避免读「人民币符号 三三三点五零」）。
- 收入/结余用 `<dl>`（`dt/dd`），屏幕阅读器成对读出。
- 金额一律 `.cl-money`（tabular-nums + tnum feature），保证列对齐；读法由 aria-label 控制，保留 2 位小数。
- 对比度：奶油字 5.99:1（浅）/9.42:1（深），≥4.5:1；无依赖透明度承载信息。
- 字号放大：180 是 min-height，允许增高；胶囊在 1.35× 字号下从两列改为单列堆叠（`@container` 或宽度查询，容器宽 <300 时切换）。

### 4.8 键盘与安全区

- 非交互，无键盘行为；Tab 不进入卡片内部（错误态的「重试」是唯一焦点，44×44）。
- 顶部：卡片位于页面内容区，FloatingHeader 固定在其上方，不重叠（内容上内边距 115）。
- 底部：无固定元素；不涉及安全区（除页面统一预留）。

### 4.9 降级行为

- 本组件**不使用任何 blur**，能力检测/降低透明度开关只改变 `--cl-material-green`：`html.cl-solid-material` 下变 #4A5F4C（浅）/#2A372C（深），对比反而更高，无布局变化。
- 深色下材质透明度更低（.62），确保 #151714 不透出过多导致「发灰」；不得用 `filter` 提亮。

### 4.10 验收项

- [ ] 390×844：卡片 350×180，radius 26，左右 20，上边距 16；主数字 44px 且字距 -2。
- [ ] 375×812 / 430×932：数字不换行、不截断；¥ 与数字基线对齐。
- [ ] 浅/深色下主数字、标签、收入/结余对比度 ≥4.5:1（取色核对 2.4 的复合底色）。
- [ ] 代码审查：HeroCard 上没有任何 `backdrop-filter` / `filter`；无自创半透明白（胶囊为透明底 + 1px 材质边框）。
- [ ] 结余为负时显示「−¥…」，不使用红色。
- [ ] 全零状态显示 ¥0.00 三处，不显示「—」，不隐藏卡片。
- [ ] 加载骨架与真实卡片同尺寸（无 CLS）；错误态有「重试」且 44 命中。
- [ ] 字号放大 135% 时卡片增高、胶囊改单列，不重叠不裁切。

---

## 5. 组件 4 · DayGroup（日分组）

### 5.1 用途

按日分组账单：日期标题 + 当天支出合计 + 一张近不透明卡片（内含 TransactionRow）。解决「账单多时找不到某天」的问题，也是「首页按日分组、保留日期标题与当天支出合计」这条产品决策的载体。

### 5.2 结构（DOM 层级）

~~~html
<section class="cl-day" aria-labelledby="cl-day-2026-12-13">
  <header class="cl-day-head">
    <h3 id="cl-day-2026-12-13">12月13日 · 周六</h3>
    <p class="cl-day-total cl-money" aria-label="当日支出合计 34.00 元，收入合计 0 元">−¥34.00</p>
  </header>
  <div class="cl-card" role="list">
    <!-- TransactionRow × n -->
  </div>
</section>
~~~

> 事件契约：DayGroup 不监听业务，只把 TransactionRow 的 `edit(id)` 透传给页面（§0.2）。

### 5.3 尺寸速查表

| 部位 | 尺寸 | token 依据 |
|---|---|---|
| 分组上边距 | 24（第一个分组同值，与区块标题留白一致） | `--cl-space-6` |
| 日头 | 高 18，左右内缩 8；标题与合计两端对齐 | `--cl-lh-footnote`、`--cl-space-2` |
| 日头与卡片间距 | 8 | `--cl-space-2` |
| 卡片 | 宽 350；radius 22；1px 描边；投影 | `--cl-radius-lg`、`--cl-line-strong`、`--cl-shadow-2` |
| 行数 | 1–n，无上限（页面滚动） | — |
| 行高 | 62（≤389 宽 60；≥430 宽 64） | `--cl-row-height` |

### 5.4 视觉（浅色 / 深色）

| 属性 | 浅色 | 深色 | token |
|---|---|---|---|
| 日期标题 | #5A5F55（6.1:1） | #A6AC9F（7.1:1） | `--cl-text-3` |
| 「今天」 | #3A3E36 + 600 | #C9CDC3 + 600 | `--cl-text-2` |
| 当日支出合计 | #5A5F55 + 600，带「−」 | #A6AC9F + 600 | `--cl-text-3` |
| 当日收入（如有） | #526B54 + 600，带「+」 | #A9C0A1 + 600 | `--cl-amount-income` |
| 卡片底 | rgba(255,255,255,.88) | rgba(30,33,29,.90) | `--cl-surface-translucent` |
| 卡片描边 | #D6D6C9 | rgba(255,255,255,.16) | `--cl-line-strong` |
| 卡片投影 | 0 6px 20px -8px rgba(20,24,18,.22) | 0 6px 20px -8px rgba(0,0,0,.55) | `--cl-shadow-2` |
| 行分隔线 | inset 0 0.5px 0 #E6E5DC（左缩 64） | inset 0 0.5px 0 rgba(255,255,255,.085) | `--cl-line` + `--cl-hairline` |
| 模糊 | **无**（卡片近不透明，正文背后不允许模糊） | 同左 | — |

### 5.5 全部状态

| 状态 | 触发 | 表现 |
|---|---|---|
| 默认 | 当日有账单 | 日期 + 合计 + 卡片行 |
| 按压 | 不适用 | 容器无交互；按压反馈由 TransactionRow 自己承担 |
| 选中 | 不适用 | — |
| 禁用 | 不适用 | — |
| 加载 | 首屏读取 >120ms | 2 组骨架：日头灰条 18×120 / 18×90，卡内 3 行 62 高骨架；`aria-busy`；无 shimmer 位移 |
| 错误 | 页面级读取失败 | DayGroup 不渲染；页面顶部显示 InlineError + 重试（见 Feedback），**不要**渲染空卡假装没数据 |
| 空 | 当日无记录 | 该分组**不渲染**（不留空档）；整个月为空时由 EmptyState 承担 |

### 5.6 交互与动效

- 无点击/手势；日期头不 sticky（sticky 在玻璃层下会触发额外合成，且 brief 未要求）。
- 数据变更：新增/删除后行以 200ms 高度/透明度收起或展开（`--cl-dur-state`）；减少动效时瞬时。
- 月份切换：整组内容 120ms 淡入（与 Hero 同步），不逐组错峰（避免连续动效噪音）。

### 5.7 无障碍

- `<section aria-labelledby>` + `<h3>`（页面 h1 → h2「收支明细」→ h3 日期），日期用完整文本（「12月13日 星期六」），屏幕阅读器可定位。
- 卡片 `role="list"`，行 `role="listitem"`；行内按钮是 TransactionRow 的整行按钮（见 §6）。
- 日头合计 `aria-label` 同时读出支出与收入（视觉只显示支出时，收入有则视觉追加）。
- 对比度：日期/合计 6.1:1、收入 5.4:1（浅）；深色 7.1/9.2。分隔线在深色下仍可见（`--cl-line` alpha .085 在 #1E211D 上约 1.5:1，仅装饰允许）。
- 字号放大：日头允许换行（合计掉到第二行右对齐），卡片行 min-height 撑高，不裁切。

### 5.8 键盘与安全区

- 容器无键盘行为；行按钮按 DOM 顺序 Tab。
- 底部：页面统一预留 124；最后一张卡片滚到底时不被 TabBar 遮挡。
- 横向：卡片用 `margin-inline: var(--cl-page-gutter)`，横屏时叠加安全区。

### 5.9 降级行为

- 无材质，不涉及 blur 降级；`html.cl-solid-material` 下卡片底变纯色（tokens 未改 `--cl-surface-translucent`，但 .cl-solid-material 只改玻璃与主卡——本卡片保持 88% 白，视觉几乎无差；如需完全实色，用 `background: var(--cl-surface)` 的保守档）。
- 深色：卡片底 90% 深色，文字对比 10:1；不得用阴影代替层次（深色阴影几乎不可见，层次靠表面明度）。

### 5.10 验收项

- [ ] 390×844：日头 13/18，合计与标题同一基线；卡片 radius 22、宽 350。
- [ ] 今天显示「12月13日 · 周六」并可读「今天」；无记录日不出现空分组。
- [ ] 当日只有收入时，合计显示「+¥…」且用 `--cl-amount-income`。
- [ ] 同一天有支出+收入时，支出为主、收入追加，aria-label 两值都读。
- [ ] 行分隔线左缩 64、0.5px；最后一行无分隔线。
- [ ] 深色下卡片与页面底色有可辨层次（#1E211D vs #151714），文字 ≥4.5:1。
- [ ] 骨架与真实分组同高（无 CLS）；错误态不渲染空卡。
- [ ] 字号放大 135%：日头可换行、行不裁切、卡片不被 TabBar 遮住。

---

## 6. 组件 5 · TransactionRow（账单行）

### 6.1 用途

一张账单的完整表达：分类图标 + 分类名 + 备注 + 金额（收入/支出）。整行是编辑入口（点击进入记账 Sheet 的编辑态），**不再在行内放删除**——破坏性操作移出拇指舒适区，避免现状中「×」按钮 <44 且误删无 undo 的问题（01-audit M4 / D2）。

### 6.2 结构（DOM 层级）

~~~html
<div class="cl-row-item" role="listitem">
  <button class="cl-row" type="button"
          aria-label="编辑：餐饮，午餐 · 牛肉面，支出 28.00 元">
    <span class="cl-row-icon" aria-hidden="true"><svg>…</svg></span>
    <span class="cl-row-text" aria-hidden="true">
      <b class="cl-row-title">餐饮</b>
      <small class="cl-row-note">午餐 · 牛肉面</small>
    </span>
    <span class="cl-row-amount cl-money" aria-hidden="true">−¥28.00</span>
  </button>
</div>
~~~

> 整行一个 `<button>`；名称/备注/金额都 `aria-hidden`，由 button 的 `aria-label` 统一朗读（避免读成四个碎片）。金额必须是带符号的完整值（收入 +、支出 −）。事件契约：`TransactionRow` emit `edit(id)`，父级 DayGroup 透传给页面（DayGroup 自身不监听业务逻辑）。

### 6.3 尺寸速查表

| 部位 | 尺寸 | token 依据 |
|---|---|---|
| 行 | 宽 100%；`min-height` 60 / **62** / 64（≤389 / ≥390 / ≥430） | `--cl-row-height` |
| 内边距 | 上 8 / 下 8 / 左 16 / 右 16 | `--cl-space-2`、`--cl-space-4` |
| 图标底 | 36 × 36，radius 13；图标 19–20，线性 1.8 | `--cl-row-icon`；radius 13 在 components.css 定义 `--cl-radius-row-icon` 别名（12 与 16 之间的组件级 token，不散落魔法数） |
| 图标与文字间距 | 12 | `--cl-space-3` |
| 分类名 | 17 / 22 / 600，单行省略 | `--cl-fs-headline`、`--cl-lh-headline`、`--cl-ls-headline` |
| 备注 | 13 / 18 / 400，单行 `ellipsis`；与名称间距 4 | `--cl-fs-footnote`、`--cl-lh-footnote`、`--cl-space-1` |
| 金额 | 17 / 22 / 600，tabular-nums；与文字间距 12；右对齐 | `--cl-fs-money-m`、`--cl-lh-money-m` |
| 行分隔线 | 0.5px，左缩 64（16 + 36 + 12） | `--cl-hairline`、`--cl-line` |

### 6.4 视觉（浅色 / 深色）

| 属性 | 浅色 | 深色 | token |
|---|---|---|---|
| 行底 | 透明（卡片底承载） | 同左 | — |
| 分类名 | #1C1F1A（15.4:1） | #ECEEE8（15.4:1） | `--cl-text-1` |
| 备注 | #6E7367（4.87:1） | #8F9587（5.28:1） | `--cl-text-4` |
| 金额（支出） | #1C1F1A | #ECEEE8 | `--cl-amount-expense` |
| 金额（收入） | #526B54（5.4:1） | #A9C0A1（9.2:1） | `--cl-amount-income` |
| 图标底 | #F2F5EF | #1F2A21 | `--cl-accent-soft` |
| 图标 | #526B54 | #A9C0A1 | `--cl-accent` |
| 按压 | #F1F0EA | #262A24 | `--cl-fill-1` |
| 分隔线 | #E6E5DC | rgba(255,255,255,.085) | `--cl-line` |

### 6.5 全部状态

| 状态 | 触发 | 表现 |
|---|---|---|
| 默认 | 支出 / 收入 / 有备注 / 无备注 | 支出金额 text-1 带「−」；收入金额 accent 带「+」；无备注时**不渲染** `small`，行高仍 ≥60（内容垂直居中），不显示「—」 |
| 按压 | 手指按下 | 行底 `--cl-fill-1` 120ms；文字**不缩放**（避免滚动中文字发虚）；松开恢复 |
| 选中 | 不适用 | 行不是持续选中态；键盘焦点用焦点环表达 |
| 禁用 | 不适用 | 账单行始终可编辑（只读模式不在本阶段） |
| 加载 | 列表加载中 | 骨架行（见 Feedback Skeleton）：圆 36 + 两条 17/13 灰条 + 右侧 56×17 灰条 |
| 错误 | 行级不适用 | 单行不承载错误；删除/保存失败由 InlineError / Toast 表达 |
| 空 | 不适用 | 空账本由 EmptyState 表达，不渲染空行 |

### 6.6 交互与动效

- 点击整行 → 打开记账 Sheet 编辑态（`edit(id)` → 父级 `BottomSheet`）；按压 120ms 变色，无位移。
- 键盘：Enter / Space 触发；焦点环 2px `--cl-accent` 偏移 **−2**（画在行内，避免被卡片 `overflow:hidden` 裁切）。
- 数据变更：删除后该行 200ms 高度收起 + 透明度淡出；减少动效时瞬移。
- 长备注：单行省略，`title` 与 aria-label 保全文；不得让备注撑高行。

### 6.7 无障碍

- `role="listitem"` 包住整行 `<button>`；aria-label 格式固定：`编辑：{分类}，{备注或「无备注」}，{支出/收入} {金额} 元`。
- 图标 `aria-hidden`；备注截断不影响朗读（aria-label 用完整 note）。
- 命中 350×62；相邻行之间无 8pt 间隙但各自整行，不误触。
- 对比度：名称 15.4:1、备注 4.87:1（AA 下限）、金额 15.4:1 / 收入 5.4:1；深色 5.28 / 9.2。
- 字号放大：行 min-height 撑高；备注与金额允许换行到第二行（金额保持右对齐、tabular）。

### 6.8 键盘与安全区

- Tab 逐行聚焦；不实现 ↑↓ 复合控件导航（列表是阅读流，不是单选组）。
- 行内无横向滚动；安全区由页面统一处理；最后一行在卡片内，卡片底部不被 TabBar 遮挡（页面预留 124）。

### 6.9 降级行为

- 无材质、无动效依赖；`prefers-reduced-motion` 下按压变色保留（颜色变化不属于位移动画），删除收起瞬时。
- 深色下不用阴影区分行，靠 0.5px 分隔线；分隔线 alpha 已按 token 校准。

### 6.10 验收项

- [ ] 390×844：行高 ≥62，图标 36、名称 17/22、备注 13/18、金额 17/22 且右对齐。
- [ ] 支出显示「−¥28.00」、收入显示「+¥…」且颜色分别为 text-1 / accent。
- [ ] 无备注时不显示「—」、不留空行；长备注省略且 title/aria-label 有全文。
- [ ] 整行 350×62 可点，行内**没有**删除按钮；点击进入编辑。
- [ ] 金额全部 tabular-nums；修改任意一笔后同列数字垂直对齐不变。
- [ ] 键盘 Enter/Space 可编辑；焦点环在行内可见（不被圆角裁切）。
- [ ] 深色下备注 5.28:1、名称 15.4:1，分隔线可见。
- [ ] 字号放大 135% 不裁切；行高增长时卡片同步增高。

---

## 7. 组件 6 · SegmentedControl（支出 / 收入）

### 7.1 用途

记账 Sheet 顶部切换支出/收入。切换会改变分类集合，但**保留**已输入的金额、日期、备注；新类型默认选中第一个分类（与现状 `RecordView.vue:41-45` 的行为一致）。

### 7.2 结构（DOM 层级）

~~~html
<div class="cl-seg" role="group" aria-label="收支类型">
  <button class="cl-seg-btn" type="button" aria-pressed="true" data-selected>支出</button>
  <button class="cl-seg-btn" type="button" aria-pressed="false">收入</button>
</div>
~~~

> 用 `aria-pressed` 而不是 tabs/radiogroup：它不是一个会切换面板的 tablist（面板是同一个表单），读屏用户听到「支出，已按下」最直接。

### 7.3 尺寸速查表

| 部位 | 尺寸 | token 依据 |
|---|---|---|
| 容器 | 350 × **44**；radius pill；padding 4；bg `--cl-fill-1` | `--cl-radius-pill`、`--cl-space-1`、`--cl-fill-1` |
| 段按钮 | 171 × 36 视觉；**171 × 44 命中**（`::after{inset:-4px 0}`） | `--cl-hit-min` |
| 文字 | 15 / 20 / 600；选中 600 + text-1 | `--cl-fs-subhead`、`--cl-lh-subhead` |
| 选中底 | radius pill；`--cl-surface` + `--cl-shadow-1` | `--cl-surface`、`--cl-shadow-1` |

### 7.4 视觉（浅色 / 深色）

| 属性 | 浅色 | 深色 | token |
|---|---|---|---|
| 容器底 | #F1F0EA | #262A24 | `--cl-fill-1` |
| 未选中文字 | #5A5F55（5.74:1 on fill-1） | #A6AC9F（5.71:1） | `--cl-text-3` |
| 选中底 | #FFFFFF | #1E211D | `--cl-surface` |
| 选中文字 | #1C1F1A | #ECEEE8 | `--cl-text-1` |
| 选中投影 | 0 1px 2px rgba(20,24,18,.05) | 0 1px 2px rgba(0,0,0,.40) | `--cl-shadow-1` |
| 按压 | 容器内目标段底色 `--cl-fill-2`；文字 text-2 | 同左 | `--cl-fill-2`、`--cl-text-2` |

### 7.5 全部状态

| 状态 | 触发 | 表现 |
|---|---|---|
| 默认 | 打开记账 Sheet | 「支出」选中（白底 + text-1），「收入」未选中（text-3） |
| 按压 | 按住任一段 | 该段背景 `--cl-fill-2`（选中段也变），120ms；不缩放（避免字重变化 + 缩放叠影） |
| 选中 | 切换后 | 白底**直接切换**（200ms 背景/文字过渡），无横向滑动动画；`aria-pressed` 更新 |
| 禁用 | 保存中 | 两段 `aria-disabled="true"` + `opacity:.5` + `pointer-events:none`；焦点仍可停留但不可改 |
| 加载 | 不适用 | 保存加载由 PrimaryButton 承担 |
| 错误 | 不适用 | 类型本身不会出错 |
| 空 | 不适用 | 只有两个固定选项，不存在空态 |

### 7.6 交互与动效

- 点击即切换；200ms（`--cl-dur-state`）背景/文字色过渡；**不做**左右滑动指示块（滑动需测量宽度，在 Sheet 展开动画中易抖动）。
- 切换副作用：分类列表换成对应类型，选中变为该类型第一个 active 分类；金额/备注/日期不变；若当前分类在新类型中不存在，必须重选第一个（不允许保留旧分类 id）。
- 弱动效：过渡 0ms。

### 7.7 无障碍

- `role="group" aria-label="收支类型"`；两个 `aria-pressed` 按钮；读屏「支出 已按下」。
- 命中 171×44（通过 ::after 扩展，不能靠容器 44 但实际按钮 36）。
- 焦点：Tab 两站；←/→ 在组内切换并把焦点移到目标段（可选增强，做了要写进验收）；Space/Enter 选中。
- 对比度：未选中 5.74:1、选中 15.4:1（浅）；深色 5.71 / 15.4。
- 字号放大：段文字可换行到两行（容器 min-height 44 起，随内容增高），不截断。

### 7.8 键盘与安全区

- 无系统键盘；物理键盘 ←/→ 可选、Tab/Space 必做。
- 位于 Sheet 顶部固定头部之下、body 第一个元素；键盘（系统）弹出时随 body 滚动，不固定。

### 7.9 降级行为

- 无材质；`prefers-reduced-motion` 下无过渡；`html.cl-solid-material` 不影响。
- 深色下选中底用 `--cl-surface`（#1E211D）与容器 #262A24 的明度差建立层次，不靠阴影。

### 7.10 验收项

- [ ] 容器 350×44、radius pill；两段各 171 宽、命中 44 高（box 实测）。
- [ ] 默认「支出」白底选中；点击「收入」200ms 内完成切换且 aria-pressed 正确。
- [ ] 切换后分类网格换成收入分类、默认选中第一个；金额/备注/日期保留。
- [ ] 保存中两段禁用（aria-disabled），不可再切换。
- [ ] 深色下选中/未选中文字对比度 ≥4.5:1。
- [ ] 键盘 Tab/Space 可用；焦点环在容器内可见。
- [ ] 字号放大 135% 不截断、不溢出。

---

## 8. 组件 7 · CategoryGrid（分类网格）

### 8.1 用途

4 列分类选择，记账 Sheet 内的核心输入之一。默认选中当前类型的第一个分类；编辑态回填原分类；**已停用/缺失分类必须显式处理**（修复 01-audit D12：现状会静默保存用户看不见的分类）。

### 8.2 结构（DOM 层级）

~~~html
<div class="cl-catgrid" role="radiogroup" aria-label="分类">
  <button class="cl-cat" type="button" role="radio" aria-checked="true" tabindex="0">
    <span class="cl-cat-tile" aria-hidden="true"><svg>…</svg></span>
    <span class="cl-cat-name">餐饮</span>
  </button>
  <!-- … 4 列 × 2 行（支出 8 类；收入 5 类 → 4 + 1） -->
</div>
~~~

### 8.3 尺寸速查表

| 部位 | 尺寸 | token 依据 |
|---|---|---|
| 网格 | 宽 350；4 列；列距 8、行距 8 | `--cl-space-2` |
| 单元格 | **81 × 66**（≥44 命中）；padding-block 4；radius 16 | `--cl-space-1`、`--cl-radius-md` |
| 图标底 | 36 × 36，radius 12 | `--cl-row-icon`、`--cl-radius-sm` |
| 分类名 | 13 / 18 / 500；选中 600；单行省略 | `--cl-fs-footnote`、`--cl-lh-footnote` |
| 选中描边 | inset 0 0 0 1px `--cl-accent-soft-border`（不占布局） | `--cl-accent-soft-border` |

### 8.4 视觉（浅色 / 深色）

| 属性 | 浅色 | 深色 | token |
|---|---|---|---|
| 单元格底（默认） | 透明 | 透明 | — |
| 图标底（默认） | #F1F0EA | #262A24 | `--cl-fill-1` |
| 图标（默认） | #5A5F55 | #A6AC9F | `--cl-text-3` |
| 名称（默认） | #3A3E36（10.9:1） | #C9CDC3（10.1:1） | `--cl-text-2` |
| 单元格底（选中） | #F2F5EF | #1F2A21 | `--cl-accent-soft` |
| 选中描边 | #CBD8C2 | #2F4032 | `--cl-accent-soft-border` |
| 图标底（选中） | #526B54 / 图标 #F6F6F3 | #5F7A62 / 图标 #F4F8F1 | `--cl-accent-fill`、`--cl-on-accent` |
| 名称（选中） | #526B54 + 600（5.3:1 on accent-soft） | #A9C0A1 + 600 | `--cl-accent` |
| 按压 | 背景 `--cl-fill-1` + `scale(.96)` 120ms | 同左 | `--cl-fill-1`、`--cl-press-scale` |
| 停用项 | 整体 `opacity:.5`；aria-label 说明「已停用」 | 同左 | — |

### 8.5 全部状态

| 状态 | 触发 | 表现 |
|---|---|---|
| 默认 | 打开 Sheet | 默认选中该类型第一个 active 分类；其余为默认样式 |
| 按压 | 按住某格 | 背景 `--cl-fill-1` + 缩放 .96（120ms），松开即选中 |
| 选中 | 点击 / 回填 | accent-soft 底 + 1px 内描边 + 图标底变绿 + 名称变绿 600；`aria-checked="true"` |
| 禁用 | 编辑态分类已停用 | 该项**仍然渲染**（让用户知道自己原来选的是什么），灰化 + `aria-disabled="true"` + aria-label「餐饮，已停用，请重新选择」；**保存按钮保持禁用**直到用户重选 active 分类（修复 D12） |
| 加载 | 分类读取中 | 8 个 66 高骨架格（图标圆 + 18 高灰条）；`aria-busy` |
| 错误 | 分类读取失败 | 网格位置显示 InlineError：「分类加载失败」+ 44 高「重试」；保存禁用（不能拿空分类保存） |
| 空 | 分类数组为空 | InlineError 变体：「当前没有可用分类」+ 说明「若刚恢复过空备份，重新加载会重建内置分类」+「重新加载」按钮（现状刷新即可重建，证据 `src/repositories/db.ts:20-23`；不新增后端能力） |

### 8.6 交互与动效

- 点击即选中（无需二次确认）；选中反馈 200ms（`--cl-dur-state`）颜色过渡，不做缩放弹跳。
- 类型切换（SegmentedControl）→ 网格内容整体替换，render 后自动选中第一个 active 分类；不在切换瞬间做错峰动画。
- 行数变化（收入 5 类）→ 网格左对齐，最后一行不居中（保持 4 列栅格对齐）。
- 弱动效：过渡 0ms；按压缩放 1。

### 8.7 无障碍

- `role="radiogroup" aria-label="分类"`；每格 `role="radio" aria-checked`；aria-label 为「{分类名}」，停用项追加「已停用，请重新选择」。
- Roving tabindex：只有选中项 `tabindex="0"`，其余 `-1`；←/→ 移动 ±1、↑/↓ 移动 ±4（按 4 列换算）。
- 命中 81×66；相邻 8pt；焦点环 2px `--cl-accent` 偏移 −2。
- 对比度：默认名称 10.9:1（浅）/10.1（深）；选中名称 5.3:1（浅）/7+（深）；图标在选中底上 5.4:1。
- 字号放大：分类名允许两行（min-height 增高），网格行高自适应；不允许截断到只剩一个字。

### 8.8 键盘与安全区

- 键盘：Tab 进入网格 → 方向键移动 → Space/Enter 选中；Esc 由 BottomSheet 处理（关闭需经过放弃确认）。
- 布局：网格位于 Sheet body 内，系统键盘（备注/日期）弹出时可滚动；底部键盘区收起后网格不得被裁切。
- 安全区：不贴底，无直接安全区依赖；横屏时随 Sheet 的 `padding-inline`。

### 8.9 降级行为

- 无材质；不涉及 blur。
- 深色下选中底 #1F2A21 与图标底 #262A24 明度接近，因此**必须**保留 1px 内描边（`--cl-accent-soft-border`）来区分选中，不能只靠底色。
- 减少动效下选中仍是颜色变化（不属于动画）。

### 8.10 验收项

- [ ] 390×844：4 列 × 2 行，格 81×66，列/行距 8；收入 5 类时左对齐不居中。
- [ ] 默认选中第一个分类；点击其他格立即选中（aria-checked 正确、无二次点击）。
- [ ] 编辑已有账单时回填原分类；若该分类已停用，仍渲染但灰化且保存禁用直到重选。
- [ ] 分类读取失败/为空时显示 InlineError + 44 高「重试」/「重新加载」，保存禁用。
- [ ] 深色下选中态靠 1px 描边可辨（截图对比）。
- [ ] 方向键/空格可用；焦点环不被格子裁切。
- [ ] 字号放大 135% 时名称不截断成单字、网格不横向溢出。

---

## 9. 组件 8 · AmountDisplay（金额显示 / 输入态）

### 9.1 用途

记账 Sheet 的金额显示区：显示 ¥ + 等宽大数字，驱动自定义数字键盘，处理 **空/0、有效、超限、非法** 四态。**不是原生 input**：iOS 不弹系统键盘（符合「键盘固定底部 + 单手可达」决策）；桌面物理键盘输入由 Keypad 监听。

### 9.2 结构（DOM 层级）

~~~html
<div class="cl-amount" role="group" aria-labelledby="cl-amount-sr-label">
  <span id="cl-amount-sr-label" class="cl-sr-only">金额（元）</span>
  <div class="cl-amount-head">
    <!-- 正常态显示提示；错误态同一位置切换为错误文案，避免跳版 -->
    <span class="cl-amount-hint" aria-hidden="true">金额（元）</span>
    <span class="cl-amount-error" role="alert" aria-live="assertive">单笔金额最多 9 位整数</span>
    <button class="cl-amount-clear" type="button" aria-label="清空金额">清空</button>
  </div>
  <p class="cl-amount-value cl-money" role="status" aria-live="polite" aria-atomic="true"
     aria-label="金额 0.00 元">
    <span aria-hidden="true">¥</span><span aria-hidden="true">0.00</span>
  </p>
</div>
~~~

### 9.3 尺寸速查表

| 部位 | 尺寸 | token 依据 |
|---|---|---|
| 区块 | 350 × **78**（8 + 18 + 4 + 48） | `--cl-space-2`、`--cl-space-1` |
| 提示 / 错误行 | 18 高；13 / 18 | `--cl-lh-footnote`、`--cl-fs-footnote` |
| 金额 | 44 / 1.08 / -2 / 700；tabular-nums；居中 | `--cl-fs-money-xl`、`--cl-lh-money-xl`、`--cl-ls-money-xl` |
| 货币符号 | 22 / 28 / 600；与数字间距 4 | `--cl-fs-title-2`、`--cl-space-1` |
| 清空按钮 | 视觉文字 13；命中 **44×44**（绝对定位右上） | `--cl-hit-min` |

### 9.4 视觉（浅色 / 深色）

| 属性 | 浅色 | 深色 | token |
|---|---|---|---|
| 空 / 0 | #6E7367（4.87:1，占位语义） | #8F9587（5.28:1） | `--cl-text-4` |
| 有效 | #1C1F1A | #ECEEE8 | `--cl-text-1` |
| 提示「金额（元）」 | #6E7367 | #8F9587 | `--cl-text-4` |
| 错误文案 | #A45C4F（4.59:1） | #D99182（7.15:1） | `--cl-danger` |
| 清空按钮 | #5A5F55；按压 `--cl-fill-1` | #A6AC9F；按压 #262A24 | `--cl-text-3`、`--cl-fill-1` |
| 超限/非法时数字 | 仍用 text-1（不闪红），错误由提示行承担 | 同左 | 避免「红数字」抢注意力 |

### 9.5 全部状态

| 状态 | 触发 | 表现 |
|---|---|---|
| 空（0） | `value === ''` 或 `'0'` | 显示 ¥0.00，`--cl-text-4`；提示行「金额（元）」，无错误；保存禁用 |
| 有效 | 0 < 金额 ≤ 99,999,999,999 分且格式合法 | 数字 text-1；提示行正常；保存可用（还需分类/日期合法） |
| 超限 | 整数位 >9（> 999,999,999.99 元） | **拒绝追加第 10 位**，数字保持上一次有效值；提示行变「单笔金额最多 9 位整数」`--cl-danger`；保存禁用；aria-invalid=true |
| 非法 | 物理键盘/粘贴出现第二个「.」、字母、负号等 | 丢弃该次输入，数字不变；提示行「金额格式不正确」；保存禁用 |
| 按压 | 不适用 | 显示区不可点（清空按钮除外，44 命中，按压变色 120ms） |
| 选中 | 不适用 | 无文本选择；`user-select:none` |
| 禁用 | 保存中 | 数字与提示 `opacity:.6`；清空按钮 disabled；键盘同时禁用（Keypad 承担） |
| 加载 | 不适用 | 记账是本地写入，无加载态；保存中状态在 PrimaryButton |
| 错误 | 保存失败（DB 写失败） | 提示行不足以表达 → 用 InlineError 在 Sheet body 顶部（danger）+ Toast danger；金额区保持可编辑，焦点回保存按钮 |

> 「错误」与「超限/非法」是两类：前者是提交失败（无网络，只有 IndexedDB 异常），后者是输入校验。保存失败时**不要**把金额标红，避免用户误以为金额错了。

### 9.6 交互与动效

- Keypad 每按一次即时更新（无动画，避免数字闪）；非法键不改变显示，错误提示 200ms 淡入。
- 输入静默 400ms 后 `aria-live` 播报一次当前金额（避免每键都读，打断用户）。
- 「清空」：点击清空（视觉回到 ¥0.00，错误清除）；长按退格 500ms 同样清空（见 Keypad）。
- 数字**不做**滚动/翻牌/缩放动画；金额变化用颜色态区分空与有效。

### 9.7 无障碍

- 金额区 `role="status"` + `aria-live="polite"` + `aria-atomic="true"`，debounce 400ms 播报「金额 128.00 元」。
- 错误 `role="alert" aria-live="assertive"`，一次只保留一条；`aria-invalid="true"` 挂在 group 上；`aria-describedby` 指向错误节点。
- 金额由 aria-label 提供完整读法，内部 ¥/数字 `aria-hidden`。
- 清空按钮 44×44、aria-label「清空金额」；键盘用户 Tab 可到。
- 对比度：空/占位 4.87:1、有效 15.4:1、错误 4.59:1；均 ≥4.5:1。

### 9.8 键盘与安全区

- iOS 不聚焦任何 input → **不弹系统键盘**；数字由屏幕键盘/物理键盘驱动。
- 物理键盘（桌面/外接）：0–9、`.`、Backspace、Delete/⌘+Backspace 清空；这些监听在 `NumberKeypad` 里统一处理，AmountDisplay 不自己绑。
- 位于 Sheet body 顶部；系统键盘（备注输入）弹出时随 body 滚动到可视区；底部保存按钮由 Sheet 保证可见。
- 安全区：不直接接触底部；无独立安全区。

### 9.9 降级行为

- 无材质、无 blur；`prefers-reduced-motion` 下错误淡入即时（本来无数字动画）。
- 字号放大：金额 44px 是设计值，135% 时允许降到 `--cl-fs-money-l`（32）以不换行——这是**唯一**允许的字号降级，需在 1.35× 验收时确认不截断。

### 9.10 验收项

- [ ] 打开记账 Sheet 显示「¥0.00」，颜色为 text-4，保存禁用。
- [ ] 输入 0.01 → 有效；输入 999999999.99 → 有效；再按数字键被拒绝，提示行出现「单笔金额最多 9 位整数」，保存禁用。
- [ ] 物理键盘输入第二个「.」被丢弃，提示「金额格式不正确」，数字不变。
- [ ] 清空按钮 44×44，点击后回到 ¥0.00；长按退格 500ms 同样清空。
- [ ] 金额数字 44px、tabular-nums、居中；¥ 与数字基线与间距正确。
- [ ] 错误文案与「金额（元）」占同一行，出现/消失时键盘与分类区**不跳版**（对比截图）。
- [ ] 读屏：输入停止 400ms 后播报一次当前金额；错误用 alert 播报。
- [ ] 135% 字号下金额不换行不截断（必要时降到 32px）。

---

## 10. 组件 9 · Keypad（3×4 数字键盘）

### 10.1 用途

记账 Sheet 底部固定的 3 列 × 4 行数字键盘：1–9、小数点、0、退格。它替代 iOS 系统键盘，保证单手可达；**清空**有两个入口（金额区「清空」按钮 44×44 + 长按退格 500ms），避免长按成为唯一发现路径。

### 10.2 结构（DOM 层级）

~~~html
<div class="cl-keypad" role="group" aria-label="数字键盘">
  <div class="cl-keypad-grid">
    <button type="button" data-key="1">1</button>
    <button type="button" data-key="2">2</button>
    <button type="button" data-key="3">3</button>
    <button type="button" data-key="4">4</button>
    <button type="button" data-key="5">5</button>
    <button type="button" data-key="6">6</button>
    <button type="button" data-key="7">7</button>
    <button type="button" data-key="8">8</button>
    <button type="button" data-key="9">9</button>
    <button type="button" data-key="." class="cl-key-fn" aria-label="小数点">.</button>
    <button type="button" data-key="0">0</button>
    <button type="button" data-key="del" class="cl-key-fn" aria-label="退格">⌫</button>
  </div>
</div>
~~~

> 保存按钮**不属于** Keypad：它是 BottomSheet footer 的兄弟节点，Keypad 只负责 12 个键与物理键盘映射。

### 10.3 尺寸速查表

| 部位 | 尺寸 | token 依据 |
|---|---|---|
| 键盘容器 | 宽 350；padding-inline 0（由 Sheet footer 的 20 承担）；padding-top 8 | `--cl-space-2` |
| 键 | **111 × 48**（390 宽：(350 − 2×8) / 3）；radius 12 | `--cl-space-9`、`--cl-space-2`、`--cl-radius-sm` |
| 紧凑档（≤820 高） | 键高 **44**；键距仍 8 | `--cl-hit-min` |
| 键距 | 8（横竖一致） | `--cl-space-2` |
| 数字字号 | 22 / 28 / 400，tabular-nums | `--cl-fs-title-2`、`--cl-lh-title-2`、`--cl-num-variant` |
| 功能键（./⌫） | 13 / 18 / 600（⌫ 用 24 线性图标） | `--cl-fs-footnote`、`--cl-space-6` |
| 底部保存按钮 | 350 × 52，与键盘间距 8 | `--cl-space-9` + `--cl-space-1`、`--cl-space-2` |

### 10.4 视觉（浅色 / 深色）

| 属性 | 浅色 | 深色 | token |
|---|---|---|---|
| 键底 | #FFFFFF | #1E211D | `--cl-surface` |
| 键描边 | 1px #E6E5DC | 1px rgba(255,255,255,.085) | `--cl-line` |
| 键投影 | 0 1px 2px rgba(20,24,18,.05) | 0 1px 2px rgba(0,0,0,.40) | `--cl-shadow-1` |
| 数字 | #1C1F1A | #ECEEE8 | `--cl-text-1` |
| 功能键底 | 透明 | 透明 | — |
| 功能键文字/图标 | #5A5F55 | #A6AC9F | `--cl-text-3` |
| 按压 | 键底 `--cl-fill-2` + `scale(.97)` | 同左 | `--cl-fill-2`、`--cl-press-scale` |
| 非法/超限时的反馈 | 键仍正常按压，数字不追加；错误由 AmountDisplay 提示行承担 | 同左 | 不闪红、不振动（iOS 无 Vibration API） |
| 容器底 | 不加底色（与 Sheet footer 同底），不出分隔线 | 同左 | — |

### 10.5 全部状态

| 状态 | 触发 | 表现 |
|---|---|---|
| 默认 | 打开记账 Sheet | 12 键可点；小数点键在金额已含「.」时降为 `--cl-text-disabled`（仍可点，无效果） |
| 按压 | 手指按下 | 键底 `--cl-fill-2` + `scale(.97)`（120ms）；松手后 120ms 回弹；**按下即生效**（不等 300ms） |
| 选中 | 不适用 | 键无持续选中态 |
| 禁用 | 保存中 / 金额超限（数字键） | 整体 `opacity:.5` + `aria-disabled="true"` + `pointer-events:none`（保存中）；超限时数字键仍可按压但值不追加（不整体禁用，用户需要能退格/清空） |
| 加载 | 不适用 | 保存加载在 PrimaryButton |
| 错误 | 退格到空后继续按 | 无变化（已经 0）；金额格式错误由 AmountDisplay 承担 |
| 空 | 不适用 | 键盘永远 12 键 |

### 10.6 交互与动效

- 数字/小数点：单击追加一位；小数点只允许一个。
- 退格：单击删除最后一位；**长按 500ms 清空全部**（按住期间键底保持 `--cl-fill-2`，到 500ms 执行清空并让键轻微下沉 1px 作为「已触发」反馈；不振动）。
- 超限：数字键照常反馈按压，但 AmountDisplay 拒绝第 10 位并提示；不清空已输入值。
- 物理键盘（桌面/外接）：Sheet 打开且焦点不在 `input/textarea` 时，监听 0–9、`.`、Backspace（退格）、Delete/⌘+Backspace（清空）、Escape（交给 Sheet）；数字键按住不重复（每个 keydown 一次；忽略 repeat）。
- 弱动效：按压无 scale，只变色；长按触发无下沉。

### 10.7 无障碍

- `role="group" aria-label="数字键盘"`；每个键是原生 `<button>`，文本即 1–9/0；小数点 `aria-label="小数点"`、退格 `aria-label="退格"`。
- 命中 111×48（紧凑 111×44），远大于 44；键距 8。
- 焦点：Tab 依次 1…9、.、0、⌫；焦点环 2px `--cl-accent` 偏移 −2（键内）。屏幕阅读器用户可逐键操作，值变化由 AmountDisplay 的 `aria-live` 统一播报（不逐键播报）。
- 长按清空对键盘/读屏不可发现 → 必须同时提供 AmountDisplay 上的「清空」44 按钮（本设计保留），长按只是增强。
- 对比度：数字 15.4:1、功能键 5.74:1（浅）/5.71（深），均 ≥4.5:1。

### 10.8 键盘与安全区

| 项 | 规则 |
|---|---|
| 位置 | 位于 Sheet footer 顶部，**不在视口 fixed**；随 Sheet 定位，避免 iOS 键盘顶飞 fixed 元素 |
| 安全区 | 底部留白由 Sheet footer 的 `calc(var(--cl-space-2) + var(--cl-safe-bottom))` 承担；键区本身不直接接触 Home Indicator |
| 系统键盘 | 备注/日期输入框获得焦点时，**收起自定义键盘**（`hidden` + 不占高），底部只保留 PrimaryButton 贴在系统键盘上沿；失焦后恢复 |
| 紧凑档 | `@media (max-height: 820px)`：键高 44、段落间距 8、body 底 padding 4，保证 375×812 不滚动 |
| 横屏 | 键宽自适应；底部安全区改左右安全区时，footer 同步 `padding-inline: max(var(--cl-space-5), var(--cl-safe-left/right))` |

### 10.9 降级行为

- 无材质；`prefers-reduced-motion` 下无缩放、无下沉，按键色变保留。
- `html.cl-solid-material` 不影响（本来就实色）。
- 低性能：键无阴影动画、无渐变；按压只改 background-color，避免触发重绘扩散。

### 10.10 验收项

- [ ] 390×844：键 111×48、键距 8、radius 12；4 行总高 216；保存按钮 52 高在其下 8。
- [ ] 375×812 紧凑档：键高 44，整张 Sheet 不出现滚动（body 余量 ≥4）。
- [ ] 按下即出按压态（<100ms），松手回弹；数字输入正确，小数点最多一个。
- [ ] 退格单击删一位；长按 500ms 清空；长按不是唯一清空入口（金额区「清空」44 按钮存在）。
- [ ] 保存中键盘整体禁用（aria-disabled + pointer-events none）。
- [ ] 备注输入框聚焦时自定义键盘收起、保存按钮仍可见；失焦后恢复。
- [ ] 物理键盘 0–9、小数点、Backspace、Delete 均生效；按住不重复输入。
- [ ] 键盘 Tab 可达每个键；焦点环在键内可见；读屏可逐键操作。

---

## 11. 组件 10 · BottomSheet（通用底部 Sheet）

### 11.1 用途

两用：**form**（记账 Sheet，生产）+ **confirm**（恢复账本确认，消费/设置）。提供抓手、头部、滚动区、底部固定区、系统键盘联动、下滑/遮罩/Esc 关闭。**面板与遮罩都不模糊**——这是本设计最容易被做错的一处。

### 11.2 结构（DOM 层级）

~~~html
<!-- 用原生 <dialog>：自带 top-layer、焦点陷阱、Esc、::backdrop -->
<dialog class="cl-sheet cl-sheet--form" aria-labelledby="cl-sheet-title">
  <div class="cl-sheet-grab" aria-hidden="true"><span></span></div>

  <header class="cl-sheet-head">
    <button class="cl-sheet-cancel" type="button">取消</button>
    <h2 id="cl-sheet-title">记一笔</h2>
    <span class="cl-sheet-spacer" aria-hidden="true"></span>
  </header>

  <div class="cl-sheet-body">
    <!-- 分段 / 金额 / 分类 / 日期 / 备注 -->
  </div>

  <footer class="cl-sheet-foot">
    <div class="cl-sheet-dirty" hidden><!-- 放弃确认条，非嵌套 Sheet --></div>
    <NumberKeypad v-show="!systemKeyboardOpen" />
    <PrimaryButton label="保存账单" />
  </footer>
</dialog>
~~~

confirm 变体：head 同构（取消 + 标题 + spacer）；body = 说明 + 备份/当前计数 + 空备份警告 + 复选框；footer = 取消 / 确认恢复两个按钮（52 高）。**不新建 ConfirmSheet 组件**。

### 11.3 尺寸速查表

| 部位 | 尺寸 | token 依据 |
|---|---|---|
| 面板 | 宽 min(100%, 680)；高 form = 视口 − 顶部；confirm = 内容自适应（上限同） | `--cl-page-max` |
| 面板顶 | `max(var(--cl-sheet-top), calc(var(--cl-safe-top) + var(--cl-space-9) + var(--cl-space-1)))` = **99**（390×844） | `--cl-sheet-top`、`--cl-safe-top`、`--cl-space-9` |
| 圆角 | 顶部 30，底部 0 | `--cl-radius-sheet` |
| 抓手 | 视觉 36 × 5；拖拽命中 **88 × 44**；上边距 8 | `--cl-grabber-w`、`--cl-grabber-h`、`--cl-space-2` |
| 头部 | 高 44；左右 20；标题 17/22 600；取消 15/20 + 44×44 命中 | `--cl-nav-height`、`--cl-space-5`、`--cl-fs-headline` |
| body | 左右 20；上 8；下 8；独立滚动；overscroll contain | `--cl-space-5`、`--cl-space-2` |
| form footer | 上 8 + 键盘 216 + 8 + 保存 52 + 下 8 + 安全区 34 = **326** | 见 §10、§12 |
| confirm footer | 上 8 + 按钮 52 + 下 8 + 安全区 34 = **102** | `--cl-space-2`、`--cl-safe-bottom` |
| 遮罩 | 全屏，纯色压暗 | `--cl-scrim` |

### 11.4 视觉（浅色 / 深色）

| 属性 | 浅色 | 深色 | token |
|---|---|---|---|
| 面板底 | #FBFAF7（不透明） | #191C18（不透明） | `--cl-bg-elevated` |
| 顶部描边 | 0.5px #D6D6C9 | 0.5px rgba(255,255,255,.16) | `--cl-hairline`、`--cl-line-strong` |
| 投影 | 0 -20px 60px -24px rgba(14,20,15,.55) | 0 -20px 60px -24px rgba(0,0,0,.8) | `--cl-shadow-sheet` |
| 遮罩 | rgba(16,22,17,.32)，**无 blur** | rgba(0,0,0,.45)，**无 blur** | `--cl-scrim` |
| 抓手 | #989D91 + 50% 透明 | #6E7468 + 50% | `--cl-text-disabled` |
| 标题 | #1C1F1A | #ECEEE8 | `--cl-text-1` |
| 取消 | #526B54（5.4:1） | #A9C0A1（9.2:1） | `--cl-accent` |
| 面板圆角/顶部 | 30 / 0 | 同左 | `--cl-radius-sheet` |
| 模糊 | **无** | **无** | 代码审查禁止 `backdrop-filter` |

### 11.5 全部状态

| 状态 | 触发 | 表现 |
|---|---|---|
| 默认（关闭） | 页面日常 | `<dialog>` 未 open；不占布局、不拦截事件 |
| 打开 | 点 FAB / 点行 / 点恢复 | 遮罩 200ms 淡入；面板 420ms 从底部滑入（`--cl-ease-sheet`）；背景 `inert`；焦点移入（form → 面板容器；confirm → 取消按钮） |
| 按压 | 不适用 | 面板本身不可压；内部控件各自有按压态 |
| 选中 | 不适用 | — |
| 禁用 | 提交中 | 头部取消 `aria-disabled`、遮罩/下滑关闭被忽略；footer 按钮进入 loading |
| 加载 | 提交中（保存/恢复） | PrimaryButton 显示「保存中…」/「恢复中…」；body 不滚动；Esc 不关闭（防止半途退出） |
| 错误 | 保存/恢复失败 | body 顶部 InlineError（danger）+ 焦点移到错误；按钮恢复可点；Sheet 不关闭；数据不丢 |
| 空 | 不适用 | 空备份是 confirm 的**内容态**：显示警告 + 勾选确认，不是空 Sheet |

**关闭路径**（四选一，全部可预期）：

| 路径 | form（记账） | confirm（恢复） |
|---|---|---|
| 点遮罩 | **不关闭**（防丢草稿） | 关闭 = 取消 |
| 下滑抓手/头部 | 关闭；已输入则先出「放弃这笔记录？」确认条 | 关闭 = 取消 |
| 取消按钮 | 同上（已输入先确认） | 关闭 = 取消 |
| Esc | 同上 | 关闭 = 取消 |

### 11.6 交互与动效

- 打开：400ms 内完成遮罩 + 面板；打开过程中面板内容不重新布局（footer 高度固定）。
- 下滑关闭：只在抓手/头部按下时启用；面板跟手位移，超过 **120pt** 或速度 > **0.5px/ms** 关闭；未达阈值 200ms 回弹（`--cl-ease-standard`）。不能从 body 开始拖（避免和滚动冲突）。
- 关闭：320ms（`--cl-dur-view`）下滑 + 遮罩淡出；减少动效时 0ms。
- 放弃确认条：不是嵌套 Sheet，而是 footer 内一条 44 高 inline bar（「放弃这笔记录？」+ 继续编辑 + 放弃）。默认焦点在「继续编辑」；点「放弃」直接关闭。
- 系统键盘联动（关键）：
  1. 监听 `window.visualViewport` 的 resize/scroll，把 `visualViewport.height` 写入 `--cl-kb-height`（CSS 变量）。
  2. 系统键盘打开（`input[type=date]` / 备注 `input` 聚焦）时：自定义数字键盘 `hidden`，footer 只保留 PrimaryButton；面板高度改为 `visualViewport.height − 顶部`。
  3. 保存按钮贴键盘上沿 8pt；失焦后恢复键盘与全高（200ms）。
  4. 金额/分类滚动到可视区；不整页位移。
- 滚动穿透：打开时 `html.cl-sheet-open { overflow: hidden; }` 并保持滚动位置；关闭恢复。

### 11.7 无障碍

- `<dialog aria-modal="true" aria-labelledby>`；原生 `showModal()` 提供焦点陷阱与背景 inert；关闭后焦点回到触发元素（FAB / 恢复入口）。
- 初始焦点：form → dialog 容器（`tabindex="-1"`，读屏读出对话框标题）；confirm → **取消按钮**（brief 明确要求默认焦点在取消）。
- Esc：原生 `cancel` 事件；form 有输入时先弹放弃确认条（焦点到「继续编辑」），confirm 直接关闭。
- 标题层级：Sheet 内用 `<h2>`（不与页面 h1 冲突；dialog 自成上下文）。
- 复选框：整行 `<label>` ≥44 高可点；`accent-color` 仅作增强，选中态另用 2px 描边 + 勾图标（iOS 26.2 前 `accent-color` 不完整）。
- 对比度：面板底与文字 15.4:1；取消 5.4:1；危险确认按钮见 §12；遮罩不承载文字。

### 11.8 键盘与安全区

| 项 | 规则 |
|---|---|
| 顶部 | 面板顶 99（390×844）；露出两枚悬浮胶囊（底部 99），用户始终知道当前月份/品牌 |
| 底部 | footer 下内边距 = `calc(var(--cl-space-2) + var(--cl-safe-bottom))`；confirm 同 |
| 系统键盘 | 见 11.6；用 `visualViewport` 而不是 `100vh` 猜测；禁止把 footer 用 `position:fixed` 贴视口底（iOS 会顶飞） |
| 横屏 | `padding-inline: max(var(--cl-space-5), var(--cl-safe-left/right))`；面板最大宽 680 居中 |
| 大字号 | body 滚动、footer 固定；保存按钮永远可见（不因内容变长被推走） |

### 11.9 降级行为

- **无 blur 可降级**（本来就没有）；`html.cl-solid-material` 不影响 Sheet（面板已不透明）。
- `<dialog>` 基线：iOS 18+ 全部支持（15.4+）；如遇极老 WebView，退化为 `<div role="dialog">` + 手动焦点陷阱 + `body` 滚动锁（保留同一套样式类）。
- 弱动效：打开/关闭/回弹 0ms；遮罩直接显隐。
- 低性能：面板无阴影动画、无渐变，只有 transform/opacity 两个合成属性。

### 11.10 验收项

- [ ] 390×844：面板顶 99、圆角 30、抓手 36×5；上方仍露出品牌/月份胶囊。
- [ ] 打开 420ms、关闭 320ms；减少动效时瞬时；打开过程中无布局跳动。
- [ ] 代码审查：`.cl-sheet`、`::backdrop`、footer 上**没有任何** `backdrop-filter/filter`。
- [ ] form 记账：有输入时点遮罩不关闭；点取消/下滑/Esc 出现「放弃这笔记录？」确认条，默认焦点「继续编辑」。
- [ ] confirm 恢复：点遮罩/取消/Esc 均关闭且不写库；默认焦点在取消；提交中不可关闭。
- [ ] 备注输入框聚焦：自定义键盘收起、保存按钮贴在系统键盘上沿且可见；失焦恢复。
- [ ] 焦点陷阱生效（Tab 不跑到背景）、关闭后焦点回到触发按钮；背景 inert。
- [ ] 375×812：面板不出现整页滚动，body 内可滚；保存按钮始终可见。

---

## 12. 组件 11 · PrimaryButton（底部大保存按钮）

### 12.1 用途

**唯一**的提交入口：记账 Sheet 底部「保存账单 / 保存修改」、恢复确认 Sheet 的「确认恢复」、空态「记一笔」。顶部导航**不放保存**（用户决策 2）。承载四态：默认 / 加载 / 成功 / 错误，并负责把「为什么不能保存」讲清楚。

### 12.2 结构（DOM 层级）

~~~html
<button class="cl-primary" type="button"
        aria-disabled="false" aria-busy="false"
        aria-describedby="cl-save-reason">
  <span class="cl-primary-label">保存账单</span>
  <span class="cl-primary-spinner" aria-hidden="true"></span>
</button>
<p id="cl-save-reason" class="cl-sr-only">金额为 0，暂时不能保存</p>
~~~

> 校验不通过时**不**用原生 `disabled`：按钮仍在 Tab 顺序里，点击时把焦点留在按钮并朗读/显示原因（原生 disabled 会让键盘用户无法发现「为什么点不了」）。只有保存中才用 `aria-busy` + 拦截点击。

### 12.3 尺寸速查表

| 部位 | 尺寸 | token 依据 |
|---|---|---|
| 按钮 | 350 × **52**（= 48 + 4）；radius 16；padding-inline 20 | `--cl-space-9` + `--cl-space-1`、`--cl-radius-md` |
| 文字 | 17 / 22 / 600 / -0.2 | `--cl-fs-headline`、`--cl-lh-headline`、`--cl-ls-headline` |
| 加载图标 | 20 × 20，与文字间距 8 | `--cl-space-5`、`--cl-space-2` |
| 危险变体 | 同尺寸；确认 Sheet footer 内两按钮各 1fr、间距 8 | `--cl-space-2` |
| 空态变体 | 高 52；宽 auto（padding-inline 24）；最小宽 160 | `--cl-space-6` |

### 12.4 视觉（浅色 / 深色）

| 属性 | 浅色 | 深色 | token |
|---|---|---|---|
| 主按钮底 | #526B54 | #5F7A62 | `--cl-accent-fill` |
| 主按钮字 | #F6F6F3（5.4:1） | #F4F8F1（**4.40:1，见 §15 修订项**） | `--cl-on-accent` |
| 按压底 | #3E5342 | #6D8A70 | `--cl-accent-fill-pressed` |
| 投影 | 0 6px 20px -8px rgba(20,24,18,.22) | 0 6px 20px -8px rgba(0,0,0,.55) | `--cl-shadow-2` |
| 禁用底 / 字 | #F1F0EA / #989D91（2.43:1，禁用态不承载信息） | #262A24 / #6E7468（2.76:1） | `--cl-fill-2`、`--cl-text-disabled` |
| 危险变体底 / 字 | #A45C4F / #FBFAF7（4.77:1） | #D99182 / #151714（≈7:1） | `--cl-danger`、`--cl-paper-0`/`--cl-bg` |
| 成功态 | 文案「已保存 ✓」，底不变，左侧对勾 20 | 同左 | 不新增颜色 |
| 焦点环 | `--cl-paper-0` 2px（绿色/红色底上可见） | 同左 | `--cl-paper-0` |

### 12.5 全部状态

| 状态 | 触发 | 表现 |
|---|---|---|
| 默认 | 金额有效 + 分类已选 + 日期合法 | 绿色实底，文案「保存账单 / 保存修改」；可点 |
| 按压 | 手指按下 | 底色 `--cl-accent-fill-pressed` + `scale(.97)` 120ms；松开回弹 |
| 选中 | 不适用 | — |
| 禁用 | 金额 0/超限/非法、分类为空或停用、日期未来、保存中 | 底色 `--cl-fill-2`、字 `--cl-text-disabled`、`aria-disabled="true"`；仍可聚焦；点击时焦点留在按钮并把原因写入 `aria-describedby` + 屏幕可见的 InlineError（金额错误在金额区、日期错误在日期字段、分类错误在网格） |
| 加载 | 保存中 | 20px 旋转环（800ms linear，`prefers-reduced-motion` 时改为静态「…」）+「保存中…」；`aria-busy="true"`；拦截重复点击 400ms |
| 成功 | 写入成功 | 文案切「已保存 ✓」600ms；同时 Toast「已保存」+ 列表对应行 200ms 高亮 `--cl-accent-soft`；随后关闭 Sheet（320ms）；**不**跳 URL query |
| 错误 | IndexedDB 写入失败 | 文案恢复「保存账单」；Sheet 顶部 InlineError「保存失败，请重试」（danger）+ Toast danger；焦点回按钮；不清空输入 |
| 空 | 不适用 | 按钮永远有文案 |

### 12.6 交互与动效

- 点击 → 立即 `aria-busy`，禁止二次提交；成功后 600ms 才关闭 Sheet（让用户看到「已保存」），失败则停留在 Sheet。
- 保存成功的反馈是「三重」：按钮文字 + Toast + 列表行高亮。**不依赖震动**（iOS 无 Vibration API）。
- 减少动效：旋转环静态、缩放 1、关闭瞬时。
- 保存失败不用中文技术文案（如 "QuotaExceededError"），统一「保存失败，请重试」；详细原因仅 console。

### 12.7 无障碍

- 原生 `<button>`；`aria-disabled` + `aria-busy`；原因通过 `aria-describedby` 关联（屏幕阅读器点按时可听）。
- 命中 350×52；焦点环 `--cl-paper-0` 2px、偏移 2（绿色底上使用 accent 环会隐形）。
- 加载环 `aria-hidden`；文案变化用 `aria-live="polite"` 播报「已保存」。
- 对比度：浅色 5.4:1；深色 4.40:1（token 偏差，见 §15），危险变体 4.77 / ≈7。
- 键盘：Enter/Space 触发；Tab 一站；不允许 `type="submit"` 导致表单隐式提交（统一 `type="button"` + JS 守卫）。

### 12.8 键盘与安全区

- 位于 Sheet footer 最底部、自定义键盘之下；下边距 = `calc(var(--cl-space-2) + var(--cl-safe-bottom))`。
- 系统键盘（备注/日期）打开时：自定义键盘收起，保存按钮贴在键盘上沿 8pt，始终可见（见 §11.6）。
- 物理键盘 Enter 触发保存（焦点在按钮上时）；Esc 交给 Sheet。

### 12.9 降级行为

- 无材质、无 blur；`html.cl-solid-material` 不影响。
- 深色下若 tokens 未修订（§15），保持 4.40:1 —— 报告为已知限制，不改字色为自定义灰。
- `prefers-reduced-motion`：无旋转、无缩放；「已保存」仍保留 600ms（文字反馈不是动画）。

### 12.10 验收项

- [ ] 390×844：按钮 350×52、radius 16，距底部安全区 8；自定义键盘收起时也贴在系统键盘上沿。
- [ ] 金额为 0 时按钮为禁用视觉，但仍可 Tab 聚焦；点击后屏幕显示原因、读屏可听原因。
- [ ] 保存中：转圈 +「保存中…」+ aria-busy，重复点击无效。
- [ ] 保存成功：按钮变「已保存 ✓」600ms → Sheet 关闭 → Toast「已保存」→ 列表对应行高亮；URL 无 ?saved=1。
- [ ] 保存失败：Sheet 不关闭、输入不丢、InlineError + Toast danger，焦点回按钮。
- [ ] 顶部导航**没有**保存按钮（截图 + DOM 审查）。
- [ ] 深色按钮文字对比度记录在案（若仍为 4.40:1，列入 tokens 修订，不静默放过）。
- [ ] 键盘 Enter/Space 可保存；焦点环在绿底上可见。

---

## 13. 组件 12 · Feedback（状态族）

### 13.1 用途与家族（实现位置）

Feedback 统一承担「非正常路径的表达」：空账本、加载中、字段/提交错误、一次性结果、离线、新版本。验收标准不是好看，而是**用户知道发生了什么、下一步做什么**。

| 子组件 | 用途 | 实现位置（不建 .vue） | z-index / 位置 |
|---|---|---|---|
| **EmptyState** | 空账本 / 空统计 | 页面内标记 + `components.css` 的 `.cl-empty` | 文档流内 |
| **Skeleton** | 首屏加载（本地数据，>120ms 才出现） | 页面内标记 + `.cl-skeleton` | 文档流内 |
| **InlineError** | 字段/区块错误、保存/恢复失败 | 页面内 + `.cl-inline-error` | 文档流内 |
| **Toast** | 保存/删除/备份/恢复/CSV 的一次性结果 | `App.vue`（provide/inject `toast()`） | `--cl-z-toast`（60） |
| **OfflineBanner** | 运行中由在线转离线 | `App.vue` | `calc(var(--cl-z-nav) + 1)`（21） |
| **UpdateBanner** | 新版本就绪 / 更新失败 | `App.vue`（替换现有 `.update-banner`） | `calc(var(--cl-z-tabbar) + 1)`（41） |

> **共同纪律**：六个子组件**全部禁止** `backdrop-filter`。Toast 用不透明反色底，Banner 用不透明表面色——反馈层如果也玻璃化，模糊层数会从 3 变 6，直接失控。

#### 视觉基线（浅色 / 深色，全部由 token 自动切换）

| 子组件 | 关键颜色（浅色） | 关键颜色（深色） | token |
|---|---|---|---|
| EmptyState | 图标 #526B54 / 底 #F2F5EF；标题 #1C1F1A；说明 #5A5F55 | 图标 #A9C0A1 / 底 #1F2A21；标题 #ECEEE8；说明 #A6AC9F | `--cl-accent`、`--cl-accent-soft`、`--cl-text-1/3` |
| Skeleton | 块 #F1F0EA | 块 #262A24 | `--cl-fill-1` |
| InlineError | 字段字 #A45C4F；区块底 #F7EBE7 + 文字 #1C1F1A | 字段字 #D99182；区块底 #392B28 + 文字 #ECEEE8 | `--cl-danger`、`--cl-danger-soft`、`--cl-text-1` |
| Toast | 底 #1C1F1A / 字 #FBFAF7；失败 #A45C4F / #FBFAF7 | 底 #ECEEE8 / 字 #151714；失败 #D99182 / #151714 | `--cl-text-1`、`--cl-paper-0`、`--cl-danger`、`--cl-bg` |
| OfflineBanner | 底 #F1F0EA；字 #3A3E36；关闭 #5A5F55 | 底 #262A24；字 #C9CDC3；关闭 #A6AC9F | `--cl-fill-1`、`--cl-text-2/3` |
| UpdateBanner | 底 #FFFFFF + 边 #D6D6C9；字 #3A3E36；动作 #526B54 | 底 #1E211D + 边 rgba(255,255,255,.16)；字 #C9CDC3；动作 #A9C0A1 | `--cl-surface`、`--cl-line-strong`、`--cl-text-2`、`--cl-accent` |

> 六个子组件均不使用渐变；深色下不用阴影区分层次，靠表面明度差。

### 13.2 EmptyState（空状态）

#### 结构

~~~html
<div class="cl-empty" role="status">
  <span class="cl-empty-icon" aria-hidden="true"><svg>…</svg></span>
  <p class="cl-empty-title">还没有账单</p>
  <p class="cl-empty-desc">记下第一笔收支，让这个月有迹可循。</p>
  <button class="cl-primary cl-primary--auto" type="button">记一笔</button>
</div>
~~~

#### 尺寸与视觉

| 项 | 值 | token |
|---|---|---|
| 容器 | 上 40 / 下 24 / 左右 16；居中 | `--cl-space-8`、`--cl-space-6`、`--cl-space-4` |
| 图标底 | 40 × 40 圆；底 `--cl-accent-soft`、图形 `--cl-accent` | `--cl-space-8` |
| 标题 | 17 / 22 / 600；`--cl-text-1` | `--cl-fs-headline` |
| 说明 | 15 / 20 / 400；`--cl-text-3`（6.1:1）；最大宽 280 | `--cl-fs-subhead` |
| 按钮 | PrimaryButton 空态变体：52 高、padding-inline 24 | §12 |
| 出现条件 | 账本：加载完成且 0 笔；统计：加载完成且当月无支出 | — |
| 动效 | 出现时 200ms 淡入 + 4px 上移；减少动效瞬时 | `--cl-dur-state` |
| 无障碍 | `role="status"` 只在「加载完成→空」时播报一次；标题可用 `<p>`（页面 h1/h2 已存在） | — |

#### 文案规则

| 场景 | 标题 | 说明 | 按钮 |
|---|---|---|---|
| 空账本 | 还没有账单 | 记下第一笔收支，让这个月有迹可循。 | 记一笔（主按钮；此时 FAB 隐藏） |
| 空月份（有账本但本月无记录） | 这个月还没有记录 | 切到上个月看看，或记下第一笔。 | 记一笔 |
| 空统计 | 本月还没有支出记录 | 记一笔支出后，这里会按分类排行。 | 无（避免重复行动） |
| 空分类（Sheet 内） | **不用 EmptyState** | 用 InlineError：当前没有可用分类 + 重新加载 | — |

### 13.3 Skeleton（加载骨架）

#### 结构

~~~html
<div class="cl-skeleton-list" aria-hidden="true">
  <div class="cl-sk cl-sk--hero"></div>
  <div class="cl-sk cl-sk--line" style="width:120px"></div>
  <div class="cl-sk cl-sk--card">
    <div class="cl-sk cl-sk--row"></div> × 3
  </div>
</div>
<p class="cl-sr-only" role="status" aria-live="polite">正在加载</p>
~~~

#### 尺寸与规则

| 项 | 值 | token |
|---|---|---|
| 出现条件 | 读取 Promise 未在 **120ms** 内 resolve；resolve 后立即移除 | 本地 IndexedDB 通常不出现 |
| Hero 骨架 | 350 × 180，radius 26 | 与 HeroCard 同尺寸（零 CLS） |
| 日头骨架 | 18 高 × 120 / 90 | `--cl-lh-footnote` |
| 行骨架 | 62 高，圆 36 + 两条 17/13 灰条 + 右 56×17 | `--cl-row-height` |
| 分类骨架 | 8 个 81×66 格 | §8 |
| 底色 | `--cl-fill-1`；圆角 `--cl-radius-sm` | `--cl-fill-1` |
| 动效 | 透明度 1 → .55 循环 1.4s ease-in-out（**不用渐变 shimmer**，材质纪律）；减少动效时静态 .7 | — |
| 无障碍 | 骨架 `aria-hidden`；区域 `aria-busy="true"`；「正在加载」只播报一次 | — |

### 13.4 InlineError（内联错误）

#### 结构

~~~html
<p class="cl-inline-error cl-inline-error--field" role="alert" id="cl-amount-error">
  <span aria-hidden="true">!</span>单笔金额最多 9 位整数
</p>

<div class="cl-inline-error cl-inline-error--block" role="alert">
  <span class="cl-inline-error-icon" aria-hidden="true">!</span>
  <p>保存失败，请重试</p>
  <button type="button">重试</button>
</div>
~~~

#### 尺寸与视觉

| 项 | 字段级 | 区块级 |
|---|---|---|
| 字号 | 13 / 18 | 13 / 18（正文）+ 15 / 20（标题可选） |
| 颜色（浅） | `--cl-danger` #A45C4F（4.59:1） | 文字 `--cl-text-1`、图标/左边框 `--cl-danger`（4.26:1 的 danger-on-danger-soft **不用于文字**） |
| 颜色（深） | #D99182（7.15:1） | 文字 `--cl-text-1`、图标 danger |
| 底色 | 无 | `--cl-danger-soft` + 左侧 2px danger 边 |
| 圆角 / 内边距 | — | 12 / 8 12（`--cl-radius-sm`） |
| 出现条件 | 金额超限/非法、日期未来、分类停用 | 保存失败、恢复失败、分类加载失败、页面加载失败 |
| 动效 | 120ms 淡入；消失 120ms；不推动布局（金额区占位替换） | 同上；插入 body 顶部时 body 可滚动 |
| 无障碍 | `role="alert"`、`aria-describedby` 关联字段；不只靠颜色（有「!」图标 + 文案） | 同左；错误出现后焦点不强制跳转（保存失败例外：焦点回按钮） |

### 13.5 Toast

#### 结构

~~~html
<div class="cl-toast" role="status" aria-live="polite">
  <span>已保存</span>
</div>
<!-- 失败：role="alert"，底色 danger -->
~~~

#### 尺寸与规则

| 项 | 值 | token |
|---|---|---|
| 位置 | 底部 `calc(var(--cl-tabbar-height) + var(--cl-tabbar-inset) + var(--cl-safe-bottom) + var(--cl-space-2))` = **120**；居中 | §0.4 |
| Sheet 打开时 | 改为 Sheet 顶部下方 16（不盖住保存按钮/键盘） | `--cl-space-4` |
| 尺寸 | 高 34（8 + 18 + 8）；max-width 322；radius pill | `--cl-space-2`、`--cl-space-4`、`--cl-radius-pill` |
| 底色（浅） | `--cl-text-1` #1C1F1A；文字 `--cl-paper-0`（15:1） | 反色不透明 |
| 底色（深） | #ECEEE8；文字 #151714 | 同左 |
| 失败底色 | #A45C4F / 文字 #FBFAF7（4.77:1）；深色 #D99182 / #151714 | `--cl-danger` |
| 时长 | 显示 2000ms + 进出各 200ms；一次只显示一条（新替旧） | `--cl-dur-state` |
| 出现条件 | 保存成功/失败、删除成功、备份生成、恢复成功/失败、CSV 生成；**不用于**字段校验 | — |
| 无障碍 | 成功 `role="status"`（polite）；失败 `role="alert"`；不抢焦点；不自动消失前不可操作（Toast 无按钮） | — |

#### 文案规则

| 场景 | 文案 | 备注 |
|---|---|---|
| 新增保存 | 已保存 | ≤14 中文字；不用「保存成功！」 |
| 编辑保存 | 已保存修改 | 同上 |
| 删除 | 已删除 | 撤销不在本阶段（01-audit M4），不写「可撤销」 |
| 备份 | 备份文件已生成，请确认已保存 | 下载结果在 iOS 无法确认（01-audit D3），文案不得声称已落盘 |
| 恢复成功 | 已恢复 N 笔账单 | N 用实际数字 |
| 恢复失败 | 恢复失败，账本未改变 | 必须给「下一步」：重试或换文件（详情在 Sheet 内 InlineError） |
| CSV | CSV 已生成 | 同备份，不断言落盘 |
| 保存失败 | 保存失败，请重试 | 不暴露技术错误 |

### 13.6 OfflineBanner

#### 结构

~~~html
<div class="cl-offline" role="status" aria-live="polite">
  <span>离线 · 账本仍可正常使用</span>
  <button type="button" aria-label="关闭离线提示">×</button>
</div>
~~~

#### 尺寸与规则

| 项 | 值 | token |
|---|---|---|
| 位置 | 顶部 `calc(var(--cl-safe-top) + var(--cl-space-2) + var(--cl-nav-height) + var(--cl-space-2))` = **107**；左右 `--cl-page-gutter` | §0.4 |
| 尺寸 | 高 32；padding 0 8 0 16；radius pill | `--cl-radius-pill` |
| 视觉 | 底 `--cl-fill-1`（不透明）、文字 `--cl-text-2` 13/18、关闭 44×44 `--cl-text-3` | 无模糊 |
| 出现条件 | 运行中由在线转离线（`offline` 事件）；**首次离线启动不提示**（PWA 离线是常态，避免吓用户） | — |
| 消失 | 5s 自动消失；或点关闭；恢复在线立即消失（无 Toast） | — |
| 动效 | 200ms 淡入/上移 4px；减少动效瞬时 | — |
| 无障碍 | `role="status"`（polite）；关闭按钮 44；不断言「网络错误」（本应用不依赖网络） | — |

### 13.7 UpdateBanner

#### 结构

~~~html
<div class="cl-update" role="status">
  <span class="cl-update-text">新版本已就绪</span>
  <button class="cl-update-action" type="button">立即更新</button>
  <button class="cl-update-close" type="button" aria-label="稍后更新">×</button>
</div>
~~~

#### 尺寸与规则

| 项 | 值 | token |
|---|---|---|
| 位置 | 底部 **120**（与 Toast 同基线，二者不叠加：Update 优先，Toast 上移 64） | §0.4 |
| 尺寸 | 宽 `calc(100% - 2 * var(--cl-page-gutter))` = 350；高 56；radius 16；padding 0 8 0 16 | `--cl-radius-md` |
| 视觉 | 底 `--cl-surface`（不透明）+ 1px `--cl-line-strong` + `--cl-shadow-2`；文字 13/18 `--cl-text-2`；动作 44 高、`--cl-accent` 600；关闭 44×44 | 无模糊 |
| 出现条件 | SW 检测到 `needRefresh`；或注册/更新失败（现状 D8：错误态无按钮 → 本设计必须有「重试」） | — |
| 状态 | 就绪（立即更新 / ×）；更新中（按钮禁用 +「更新中…」+ aria-busy）；失败（文案「更新失败，请重试」+「重试」）；已忽略（本次会话不再显示） | — |
| 计时器 | 更新成功路径必须 `clearTimeout`（现状 8s 定时器未清导致误报，01-audit D8） | — |
| 动效 | 200ms 上移淡入；减少动效瞬时 | — |
| 无障碍 | `role="status"`；按钮文案明确；不自动刷新页面；不抢焦点 | — |

### 13.8 六个子组件的状态矩阵（对齐「全部状态」要求）

| 状态 | EmptyState | Skeleton | InlineError | Toast | OfflineBanner | UpdateBanner |
|---|---|---|---|---|---|---|
| 默认 | 空账本显示 | 不显示（<120ms） | 不显示 | 不显示 | 不显示 | 不显示 |
| 按压 | 主按钮有 | 无交互 | 重试按钮有 | 无（不可点） | 关闭按钮有 | 两个按钮有 |
| 选中 | 不适用 | 不适用 | 不适用 | 不适用 | 不适用 | 不适用 |
| 禁用 | 按钮禁用（保存中） | 不适用 | 重试按钮禁用（重试中） | 不适用 | 不适用 | 更新中按钮禁用 |
| 加载 | 不适用（骨架承担） | 自身即加载态 | 重试中显示「重试中…」 | 不适用 | 不适用 | 更新中 |
| 错误 | 不适用 | 不适用 | 自身即错误态 | 失败 Toast | 不适用 | 更新失败态 |
| 空 | 自身即空态 | 不适用 | 空分类文案 | 不适用 | 不适用 | 不适用 |

### 13.9 键盘与安全区

- Toast / UpdateBanner / OfflineBanner 均**不抢焦点**、不进入 Tab 顺序（关闭/更新按钮除外，可 Tab 到）；Sheet 打开时被遮挡的 Banner 加 `inert`。
- 底部组件统一使用 `--cl-safe-bottom`；顶部 OfflineBanner 使用 `--cl-safe-top`；横屏时左右用安全区 + gutter 的最大值。
- 系统键盘打开时：Toast 若在 Sheet 之上，位置改为 Sheet 内顶部（§13.5），避免被键盘顶到屏幕外。

### 13.10 降级行为

- 全部无 blur；`html.cl-solid-material` 无影响（本来就实色）。
- 弱动效：所有淡入/位移 0ms；骨架改静态透明度；旋转类（更新中）改文案。
- 低性能：不使用 box-shadow 动画、不使用 CSS 渐变 shimmer；Toast/Banner 只做 opacity/transform。

### 13.11 验收项

- [ ] EmptyState：空账本显示标题/说明/主按钮；空月份文案不误导；空统计无按钮；空分类用 InlineError（不出现空态插画）。
- [ ] Skeleton：>120ms 才出现；Hero 骨架 180 高与真实卡同尺寸；无 shimmer 渐变；读屏只播报一次「正在加载」。
- [ ] InlineError：字段级与「金额（元）」同一行、不跳版；区块级有 2px 左边框 + danger-soft 底；危险文字对比度 ≥4.5:1（浅色不得把 #A45C4F 放在 #F7EBE7 上）。
- [ ] Toast：底部 120；2s 自动消失；单条替换不堆叠；成功/失败分别用 status/alert；Sheet 打开时位置在 Sheet 顶部。
- [ ] OfflineBanner：仅在线→离线时出现，5s 或关闭后消失；首次离线启动不出现；关闭按钮 44。
- [ ] UpdateBanner：就绪/更新中/失败三态齐全；失败有「重试」；更新成功不再出现 8s 误报；位置在 TabBar 上方且不遮挡内容。
- [ ] 六个子组件代码审查无 `backdrop-filter`；Toast/Banner 均为不透明底。

---

## 14. 组件 ↔ tokens 对照表

> 用法：实现时按行找 token，不要在组件里写死值。表中「关键规则」列是评审检查点。

| 组件 | 材质 / 颜色 | 尺寸 / 间距 | 字体 / 金额 | 动效 / 其他 |
|---|---|---|---|---|
| FloatingHeader | `--cl-glass-bg`、`--cl-glass-border`、`--cl-glass-sheen`、`--cl-glass-shadow`、`--cl-blur-float`、`--cl-saturate`、`--cl-text-1/2`、`--cl-accent`、`--cl-accent-soft-border` | `--cl-nav-height`、`--cl-space-1/2/3/6`、`--cl-radius-pill`、`--cl-radius-xs`、`--cl-page-gutter`、`--cl-safe-top`、`--cl-hit-min` | `--cl-fs-caption-2`、`--cl-fs-subhead`、`--cl-lh-subhead`、`--cl-num-variant` | `--cl-dur-press`、`--cl-ease-press`、`--cl-z-nav` |
| FloatingTabBar | `--cl-glass-bg/border/sheen/shadow`、`--cl-blur-nav`、`--cl-saturate`、`--cl-accent`、`--cl-text-4`、`--cl-accent-fill`/`-pressed`、`--cl-on-accent`、`--cl-bg` | `--cl-tabbar-height`、`--cl-tabbar-inset`、`--cl-fab-size`、`--cl-safe-bottom`、`--cl-space-1/2/6`、`--cl-radius-lg` | `--cl-fs-footnote`、`--cl-lh-footnote`、`--cl-weight-semibold` | `--cl-dur-press/state/view/sheet`、`--cl-ease-sheet`、`--cl-z-tabbar` |
| HeroCard | `--cl-material-green`、`--cl-material-green-border`、`--cl-material-green-sheen`、`--cl-text-on-material`、`--cl-shadow-3`（**禁止** `--cl-glass-*` / blur） | `--cl-radius-xl`、`--cl-space-2/3/4/5`、`--cl-radius-md`、`--cl-page-gutter` | `--cl-fs-money-xl`/`-lh-money-xl`/`-ls-money-xl`、`--cl-fs-title-2`、`--cl-fs-footnote`、`--cl-fs-money-m`、`--cl-num-variant` | `--cl-dur-press/state`、`--cl-ease-standard` |
| DayGroup | `--cl-surface-translucent`、`--cl-line-strong`、`--cl-line`、`--cl-text-2/3`、`--cl-amount-income`、`--cl-shadow-2` | `--cl-radius-lg`、`--cl-space-2/6`、`--cl-lh-footnote`、`--cl-row-height`、`--cl-hairline`、`--cl-page-gutter` | `--cl-fs-footnote`、`--cl-num-variant` | `--cl-dur-state`（行收起） |
| TransactionRow | `--cl-text-1/4`、`--cl-amount-expense/income`、`--cl-accent`、`--cl-accent-soft`、`--cl-fill-1`、`--cl-line` | `--cl-row-height`、`--cl-row-icon`、`--cl-space-1/2/3/4`、`--cl-hairline`、`--cl-hit-min` | `--cl-fs-headline`/`-lh-headline`、`--cl-fs-footnote`、`--cl-fs-money-m`、`--cl-num-variant` | `--cl-dur-press`、`--cl-ease-press`、`--cl-press-scale`（仅背景色变化，不缩放） |
| SegmentedControl | `--cl-fill-1/2`、`--cl-surface`、`--cl-text-1/2/3`、`--cl-shadow-1` | `--cl-radius-pill`、`--cl-space-1`、`--cl-hit-min` | `--cl-fs-subhead`、`--cl-lh-subhead`、`--cl-weight-semibold` | `--cl-dur-state`、`--cl-ease-standard` |
| CategoryGrid | `--cl-fill-1`、`--cl-accent-soft`、`--cl-accent-soft-border`、`--cl-accent-fill`、`--cl-on-accent`、`--cl-text-2/3`、`--cl-accent` | `--cl-space-1/2`、`--cl-radius-md`、`--cl-radius-sm`、`--cl-row-icon`、`--cl-hit-min` | `--cl-fs-footnote`、`--cl-lh-footnote` | `--cl-dur-state`、`--cl-dur-press`、`--cl-press-scale` |
| AmountDisplay | `--cl-text-1/3/4`、`--cl-danger` | `--cl-space-1/2`、`--cl-hit-min`、`--cl-lh-footnote` | `--cl-fs-money-xl`/`-lh-money-xl`、`--cl-fs-title-2`、`--cl-fs-footnote`、`--cl-num-variant` | `--cl-dur-press/state`（错误淡入） |
| Keypad | `--cl-surface`、`--cl-line`、`--cl-shadow-1`、`--cl-fill-2`、`--cl-text-1/3`、`--cl-text-disabled` | `--cl-space-9`（键高）、`--cl-space-2`（键距）、`--cl-radius-sm`、`--cl-hit-min`（紧凑）、`--cl-space-6`（⌫ 图标） | `--cl-fs-title-2`、`--cl-fs-footnote`、`--cl-num-variant` | `--cl-dur-press`、`--cl-ease-press`、`--cl-press-scale` |
| BottomSheet | `--cl-bg-elevated`、`--cl-line-strong`、`--cl-shadow-sheet`、`--cl-scrim`、`--cl-text-1`、`--cl-accent`、`--cl-text-disabled`（抓手） | `--cl-sheet-top`、`--cl-radius-sheet`、`--cl-space-2/5/9`、`--cl-nav-height`、`--cl-grabber-w/h`、`--cl-safe-top/bottom/left/right`、`--cl-page-max` | `--cl-fs-headline`、`--cl-fs-subhead` | `--cl-dur-sheet`、`--cl-dur-view`、`--cl-ease-sheet`、`--cl-ease-standard`、`--cl-z-scrim`、`--cl-z-sheet` |
| PrimaryButton | `--cl-accent-fill`/`-pressed`、`--cl-on-accent`、`--cl-fill-2`、`--cl-text-disabled`、`--cl-danger`、`--cl-paper-0`、`--cl-shadow-2` | `--cl-space-9`+`--cl-space-1`（高）、`--cl-radius-md`、`--cl-space-2/5/6`、`--cl-hit-min` | `--cl-fs-headline`/`-lh-headline`/`-ls-headline` | `--cl-dur-press/state`、`--cl-ease-press`、`--cl-press-scale` |
| Feedback | `--cl-fill-1`、`--cl-surface`、`--cl-text-1/2/3`、`--cl-danger`、`--cl-danger-soft`、`--cl-accent-soft`、`--cl-line-strong`、`--cl-shadow-2`、`--cl-paper-0` | `--cl-space-2/4/5/6/8`、`--cl-radius-sm/md/pill`、`--cl-safe-top/bottom`、`--cl-page-gutter`、`--cl-tabbar-height`、`--cl-tabbar-inset` | `--cl-fs-headline`、`--cl-fs-subhead`、`--cl-fs-footnote` | `--cl-dur-state`、`--cl-ease-standard`、`--cl-z-toast`、`--cl-z-tabbar`、`--cl-z-nav` |

### 14.1 组件级 token 缺口（建议 tokens v1.1 增补，本文用组合值替代）

| 缺口 | 本文替代 | 说明 |
|---|---|---|
| 行图标 radius（13） | `--cl-radius-sm` 与 `--cl-radius-md` 之间的组件别名 `--cl-radius-row-icon` | 避免在每个组件写 13px |
| 键高 / 按钮高 | `--cl-space-9`（48）/ `calc(--cl-space-9 + --cl-space-1)`（52） | 语义不直观，建议加 `--cl-key-height`、`--cl-button-height` |
| 下滑关闭阈值 / 回弹 | 120pt、200ms（组件内常量） | 须写进 `components.css` 注释，不散落 JS |
| Toast 时长 2s | `--cl-dur-state` ×10 不成立 → 组件常量 2000ms | brief 已定 2s；建议 token 化 |

---

## 15. 三个最容易做错的实现陷阱

### 陷阱 1 · 在 Sheet 里再套一层玻璃（含给遮罩加 blur）

| 项 | 内容 |
|---|---|
| 症状 | 打开记账 Sheet 时背景发糊、iPad/iPhone 12 滚动掉帧；或 Sheet 面板本身半透明，正文透过面板可读性下降 |
| 为什么会错 | 原型 `directions.html` 里 Sheet 遮罩写了 `backdrop-filter: blur(3px)`，而 tokens 的 `--cl-scrim` 注释明确「只压暗，不模糊」；HIG 也禁止把玻璃层叠在玻璃层上 |
| 错误写法 | `.cl-sheet { backdrop-filter: blur(20px); }`、`::backdrop { backdrop-filter: blur(3px); }`、Sheet 里再给分类格/键帽加半透明底 |
| 正确写法 | Sheet 面板 `background: var(--cl-bg-elevated)`（不透明）；`::backdrop { background: var(--cl-scrim); }` 且**无任何 filter**；Sheet 内所有控件用实色 `--cl-surface`/`--cl-fill-*` |
| 面积后果 | 若给遮罩加 3px 模糊，390×844 上打开记账时可见模糊面积 +11.7pp，总模糊面积冲到约 21.9%，并且**正文背后出现连续模糊**，同时违反「≤25%」与「正文背后不允许模糊」两条验收 |
| 验收 | 代码审查 `rg 'backdrop-filter' src` 只应命中 FloatingHeader/TabBar 两个 class；打开 Sheet 截图，遮罩区域取色应只有明度变化、无模糊边缘 |

### 陷阱 2 · 金额没开等宽数字 / 用浮点格式化

| 项 | 内容 |
|---|---|
| 症状 | 列表金额列不齐（1 和 8 宽度不同）、编辑后金额跳位；或金额出现 0.30000000000000004、整数分被 toFixed 变成浮点 |
| 为什么会错 | 只写了 `text-align: right` 但没开 tabular-nums；或显示层用 `(amount / 100).toFixed(2)` 把「分」转成浮点（现状 CSV 导出就有这个写法，01-audit D13） |
| 错误写法 | 金额元素漏了 `.cl-money`；用 `Number` 存金额；用 `toFixed` 做中间计算；千分位手写拼接与格式化函数不一致 |
| 正确写法 | 所有金额节点加 `class="cl-money"`（`font-variant-numeric: var(--cl-num-variant)` + `font-feature-settings: var(--cl-num-feature)`）；存储/计算全程整数分（`src/domain/money.ts` 的 `formatFen` / `parseYuan`）；显示统一走一个格式化函数，2 位小数 + 千分位 |
| 验收 | 输入 1 / 11 / 111 三次金额，截图中同列数字右对齐且宽度不变；浅/深色都检查；搜索 `toFixed` 在 UI 层应为 0 命中（CSV 服务层按 01-audit D13 另行修复，不属于本组件） |

### 陷阱 3 · 月份按钮命中区不足（以及同类「视觉尺寸当命中区」）

| 项 | 内容 |
|---|---|
| 症状 | 月份箭头点不中、误触相邻胶囊；Tab 图标、行内删除、分段控件也有同样问题 |
| 为什么会错 | 直接把视觉元素当按钮：原型箭头 24×24、现状 `.month-switch` 31×31；iOS 手指命中需要 44×44 的**不可见区域**，视觉可以更小 |
| 错误写法 | `button { width: 24px; height: 24px; }`；用 `padding` 撑高但父容器 `overflow:hidden` 把扩展裁掉；给胶囊设 `overflow:hidden` 导致焦点环/命中区被裁 |
| 正确写法 | 按钮本身 **44×44**（用 `min-width/min-height: var(--cl-hit-min)`），视觉图标 15/24 居中；命中区可在胶囊内但胶囊**不设** `overflow:hidden`；分段控件用 `::after{inset:-4px 0}` 扩展命中；所有可点元素过一次 §1.3 表格核对 |
| 验收 | Web Inspector 框选每个可点元素 ≥44×44；用拇指盲点月份箭头 10 次全部命中；焦点环不被裁切 |

---

## 16. 待 tokens 修订 / 待真机验证（不阻塞本文件定稿）

| # | 项 | 现状 | 建议 | 归属 |
|---|---|---|---|---|
| 1 | ~~深色主按钮文字对比度~~ **已修复** | 原 `--cl-on-accent` `#F4F8F1` 在 `--cl-accent-fill` `#5F7A62` 上实测 4.40:1 | **tokens v1.1 已把深色 `--cl-accent-fill` 改为 `#567055`，实测 5.08:1**；按下态 `#61805F` | 已关闭 |
ns owner（本文不擅自改） |
| 2 | ~~浅色 danger 文字在 danger-soft 上~~ **已修复** | 原 #A45C4F on #F7EBE7 = 4.26:1 | **tokens v1.1 已把 `--cl-danger` 改为 `#9A4F43`：danger-soft 上 5.03:1、页面底上 5.43:1、白底上 5.88:1**；因此 InlineError 可以安全地使用「danger 文字 + danger-soft 底」 | 已关闭 |
| 3 | 真实安全区数值 | 390×844 按 safe-top 47 / safe-bottom 34 估算 | 真机回填（02-ios-compat §7 R1），组件全部用 env token 不受影响 | 真机验收 |
| 4 | iPhone 12 玻璃帧率 | 未实测 | 按 02 §5.1 方法测 10s 滚动 ≥55fps；不达标先把 `--cl-blur-nav` 降到 12px，而不是取消玻璃 | 真机验收 R5 |
| 5 | Sheet 键盘联动 | 未实测 | 按 02 §3.5 #34 / §7 R9 验证 fixed footer 是否被顶飞；本设计已用 visualViewport + 非 fixed 方案规避 | 真机验收 |
| 6 | 玻璃胶囊下滚过深绿主卡的最差对比 | 计算 5.3:1（浅）/6.8:1（深） | 真机取色复核（02 §6.2） | 真机验收 R3 |
| 7 | ~~组件级 token 缺口~~ **已补齐** | 见 §14.1 | tokens v1.1 已增补 `--cl-key-height(48/44)`、`--cl-button-height(52)`、`--cl-radius-row-icon(13)`、`--cl-toast-duration(2000ms)`、`--cl-toast-inset(120)`、`--cl-content-top(115)`、`--cl-content-bottom(124)`、`--cl-hero-min-height(180)` | 已关闭 |

---

## 17. 交付核对清单（给工程与评审的最后一页）

| 检查项 | 通过标准 |
|---|---|
| 12 个组件齐全 | 本文 §2–§13 一一对应；实现文件 12 个（§0.2） |
| 每个组件含 10 项 | 用途 / 结构 / 尺寸速查 / 视觉双主题 / 七状态 / 交互动效 / 无障碍 / 键盘安全区 / 降级 / 验收 |
| 材质纪律 | 全站仅 3 处 `backdrop-filter`（2 胶囊 + TabBar）；模糊面积 390×844 = **10.16%（保守）/ 9.46%（可见）**，≤25% |
| 正文无模糊 | HeroCard、卡片、行、Sheet、Keypad、Toast、Banner 全部无 `backdrop-filter/filter` |
| 触控 | 19 类可点元素全部 ≥44×44（§1.3），无「视觉尺寸当命中区」 |
| 字号 | 承载信息 ≥13px；11px 只用于全大写英文角标；金额 tabular-nums |
| 动效 | 只用 `--cl-dur-*` / `--cl-ease-*`；减少动效全部归零；无触觉依赖 |
| 降级 | `@supports not` + `html.cl-solid-material` 两条路径；无 UA 检测、无 `prefers-reduced-transparency` |
| 算术自检 | Hero 180 高、Sheet 99 顶/326 footer/354 body、Keypad 216、按钮 52 —— 与 §0.4/§10/§11 一致 |

