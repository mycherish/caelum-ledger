# 02 · Phase 1.4.2 应用外壳实施报告

> **阶段**：Phase 1.4.2（= `08-handoff-plan.md` 的 1.4.1「布局骨架、悬浮导航与 Sheet 容器」，编号对照见 [00-decisions-and-mapping.md](00-decisions-and-mapping.md) §1）
> **起点**：`main` @ `5bef907`（Phase 1.4.1 已提交、未推送）；工作区干净，`design/` 保持 untracked。
> **结论**：外壳已落地。悬浮品牌胶囊 / 月份胶囊 / 悬浮胶囊 TabBar / 通用 BottomSheet 容器 + 四层样式体系完成；四条路由与全部旧页面照常工作；96 个单测、类型检查、生产构建全绿；375/390/430/1440 四档实测无横向溢出、模糊面积 11.12%（≤25% 上限）。

---

## 0. 开发前检查：与设计文档的 5 处冲突（先记录，再实施）

| # | 冲突 | 实际处理 |
|---|---|---|
| **D1** | `08 §2.3` 要求「1.4.1 就把路由改成嵌套结构，`/record` 改成 Sheet」；但本轮任务明确「保留现有四个路由、BottomSheet 只建基础组件、不提前做记账表单」 | **按本轮任务执行**：路由保持扁平（`main.ts` 一个字未改），`/record` 仍是全屏页（壳进入 bare 模式，只让出安全区）；嵌套路由 + Sheet 化留到 1.4.4 |
| **D2** | `05 §2.2` 说「MonthStepper 由 AppTopBar 的 `slot=month` 渲染」，但没写月份状态归谁；`08 §2.4` 又说月度数据归 LedgerView 局部 | 用 **provide/inject 的月份上下文**（`src/composables/useHeaderMonth.ts`）：壳持有月份，页面 inject 后自行 `watch` 重载数据 —— 既不引入全局 store，也不把数据加载挪进壳 |
| **D3** | `05 §0.4` 给出内容上下预留公式（随安全区变化），tokens 里却固定成 `--cl-content-top: 115px / --cl-content-bottom: 124px` | `layout.css` **用公式**（`calc(safe-top + space-2 + nav-height + space-4)`），不再用固定值：刘海机型得 115/124，桌面（safe-area = 0）得 68/90，避免桌面顶部一条大空白。tokens 未改动 |
| **D4** | 旧 `base.css` 是「单行压缩 + 自带一段 `@media (prefers-color-scheme: dark)`」，直接拆分风险极高 | 只**前置插入 4 行 @import**（tokens→reset→typography→layout→components），旧规则整行保留在最后；旧暗色媒体查询随页面迁移逐块删除，本轮不碰 |
| **D5** | 旧 `App.vue` 顶栏右侧有「本地存储 · 私密账本」副标题，新设计（05 §2.2）顶栏只有品牌胶囊 + 月份胶囊 | 按新设计**移除该副标题**（旧 `.privacy-note` 规则仍留在 base.css 里，1.4.7 清理）。若你要保留这句隐私说明，建议 1.4.3 放到设置页「关于」分组 —— 需要你确认 |

---

## 1. 实施摘要

| 交付 | 内容 |
|---|---|
| 4 个外壳组件 | `AppTopBar`（悬浮品牌胶囊 + `#month` 插槽）、`MonthStepper`（‹ 月份 › + 回本月）、`AppTabBar`（3 tab + 中央 FAB，悬浮胶囊）、`BottomSheet`（原生 `<dialog>` 通用容器：抓手/头/滚动体/底部区） |
| 4 层样式 | `reset.css` / `typography.css` / `layout.css` / `components.css`；`base.css` 变成 5 条 `@import` + 旧规则 |
| 应用外壳 | `App.vue` 重写：`.cl-app`（100dvh 定高）→ `.cl-scroll`（唯一纵向滚动容器）→ `.cl-page`（左右边距 + 上下公式预留）；固定悬浮顶栏 / TabBar / 底部渐隐 / 全局反馈挂载区；`/record` 走 bare 模式 |
| 月份上下文 | `provideHeaderMonth()` / `useHeaderMonth()`；账本页与统计页 inject 后共用同一个月份，顶栏胶囊切换即页面重载 |
| 纯函数 | `domain/date.ts` 新增 `currentMonthKey()` / `shiftMonthKey()`（跨年、负月、非法键校验） |
| 测试 | 新增 4 个测试文件（组件 + 契约），`tests/unit/date.test.ts` 扩 3 例 |

**未做（按任务边界）**：四页视觉重构、记账 Sheet 化、数字键盘组件化、统计/设置改版、`useSolidMaterial` 开关 UI、`color-scheme`、暗色 `theme-color`、拖拽关闭与退场动画。

---

## 2. 文件变更清单

### 新增（12 个）

| 文件 | 行数 | 说明 |
|---|---:|---|
| `src/components/AppTopBar.vue` | 84 | 悬浮顶栏：品牌胶囊（`RouterLink`→首页，已首页时滚到顶）+ `#month` 插槽；容器 `pointer-events: none`，只有胶囊接事件 |
| `src/components/MonthStepper.vue` | 133 | 月份胶囊：44×44 箭头、可回到本月的标签、非本月绿点与 `aria-label`、`aria-disabled` 语义 |
| `src/components/AppTabBar.vue` | 130 | 悬浮胶囊导航：3 个 `RouterLink`（`active-class` + `aria-current`）+ 中央 FAB（54×54，`aria-label=记一笔`，只发 `add` 事件） |
| `src/components/BottomSheet.vue` | 286 | 通用 Sheet：原生 `<dialog>`（top-layer/焦点陷阱/Esc/背景 inert）+ 遮罩 `--cl-scrim`（无模糊）+ 滚动锁 + 焦点归还 + 进入动画 |
| `src/composables/useHeaderMonth.ts` | 43 | 顶栏月份上下文（provide/inject，替代全局 store） |
| `src/styles/reset.css` | 60 | 盒模型、默认边距、字体继承、点击高光、`:focus-visible`、弱动效兜底 |
| `src/styles/typography.css` | 105 | `.cl-large-title/.cl-headline/.cl-body/.cl-subhead/.cl-footnote/.cl-caption*/.cl-eyebrow/.cl-money*` |
| `src/styles/layout.css` | 115 | `.cl-app/.cl-scroll/.cl-page`（+bare 变体）、底部渐隐、反馈挂载区、Sheet 滚动锁、`.cl-visually-hidden` |
| `src/styles/components.css` | 24 | **全站仅有的两处 `backdrop-filter`**：`.cl-glass-float`（26px）/`.cl-glass-nav`（20px） |
| `tests/unit/month-stepper.test.ts` | 55 | 4 例：当前月语义、非本月圆点与回本月、跨年箭头事件、`type=button` |
| `tests/unit/app-tab-bar.test.ts` | 70 | 5 例：三目的地 + FAB、激活态与 `aria-current`、首页不误高亮、FAB 只发事件、空账本隐藏 FAB |
| `tests/unit/bottom-sheet.test.ts` | 102 | 7 例：开关状态、滚动锁、标题 aria、取消/遮罩/Esc 三条关闭路径、`closed` 与焦点清理 |
| `tests/unit/shell-contract.test.ts` | 185 | 16 例静态契约：样式层顺序、无硬编码颜色/无重复 token/无 `!important`/无第二套暗色、玻璃白名单、Sheet 材质与无障碍、44pt 与安全区、壳结构、PWA 与路由不被破坏 |

### 修改（8 个）

| 文件 | 变更 | 原因 |
|---|---|---|
| `src/App.vue` | 重写（+127/−41） | 外壳：顶栏/滚动容器/底部导航/反馈挂载区/bare 模式；PWA 更新逻辑原样保留 |
| `src/styles/base.css` | +4 行 | 前置 `reset/typography/layout/components` 四个 `@import`（`@import` 必须在规则之前） |
| `src/domain/date.ts` | +17 行 | `currentMonthKey()` / `shiftMonthKey()`（纯函数，带校验） |
| `src/views/LedgerView.vue` | +18/−6 | 月份改为 inject 壳的上下文 + `watch` 重载；壳在场时隐藏页内旧月份条与旧悬浮「记一笔」 |
| `src/views/StatisticsView.vue` | +15/−5 | 同上（月份接线 + 隐藏页内旧月份条） |
| `tests/unit/date.test.ts` | +28 | `shiftMonthKey` 跨年/负偏移/非法键、`currentMonthKey` |
| `package.json` | +2 | **新增 2 个 devDependency**：`@vue/test-utils@^2.6.0`、`happy-dom@^15.11.7` |
| `package-lock.json` | +304/−30 | 上述两个 devDependency 的锁文件变化（`npm ci` 可复现） |

> ⚠️ **依赖变更需要你知道**：项目原本没有 DOM 测试环境，而本轮要求「BottomSheet 开关/遮罩、AppTabBar 路由状态、MonthStepper 事件」都要有测试 —— 不装 `@vue/test-utils` + `happy-dom` 就只能测纯函数。这两个都是 **devDependency（不进生产包）**，也**不是 E2E 框架**（Playwright/Cypress 一律没碰）。若不希望保留，可 `npm uninstall -D @vue/test-utils happy-dom` 并删除 4 个组件测试文件，其余（纯函数 + 契约）测试不受影响。

---

## 3. 设计规范符合情况（B 方向 + 硬约束）

| 约束 | 落实 | 实测证据 |
|---|---|---|
| 悬浮玻璃只允许 3 处 | `.cl-glass-float`（品牌/月份胶囊）+ `.cl-glass-nav`（TabBar），写在 `components.css`；组件内 0 处 `backdrop-filter` | 运行时 `getComputedStyle` 扫全页：**恰好 3 个元素**有 `backdrop-filter`；契约测试禁止其它文件出现 |
| 模糊面积 ≤25%（目标 ~9.5–10.16%） | 玻璃容器外接矩形面积/屏面积 | **390×844 = 11.12%**、375×812 = 11.71%、430×932 = 9.77%、1440×900 = 4.26% |
| Hero 主卡 / 卡片 / Sheet / 遮罩禁止模糊 | 本轮不含 Hero（1.4.3）；Sheet 与遮罩零 `filter` | 记账页（bare）玻璃元素数 = **0**；Sheet 契约测试断言 `::backdrop` 只取 `--cl-scrim` |
| 深绿主卡不模糊、90% 实色 | 未涉及（1.4.3）；token 已在位 | `--cl-material-green` 浅 `rgba(62,84,65,.90)` / 深 `rgba(74,98,78,.62)` |
| 正文基准 17px / 金额等宽 | `typography.css` 的 `.cl-body` = 17/24、`.cl-money` = `tabular-nums`；外壳文本用 token 字阶（月份 15、Tab 13、角标 11） | 契约测试锁定 `.cl-money` 与 token 引用 |
| 触控 ≥44×44 | 品牌胶囊 104×44、月份箭头 44×44、月份标签 44 高、Tab 项 115×62（390）、FAB 54×54、Sheet 取消 44×44 | 全页可点元素扫描：**外壳内 0 个 <44** |
| 4pt 栅格 | 所有间距/圆角/尺寸走 `--cl-space-*` / `--cl-radius-*` / 组件 token | 契约测试禁止新文件重定义 `--cl-*` |
| 浅色 / 深色 | 组件零暗色媒体查询，全部由 tokens 语义层切换 | 深色实测：`--cl-bg #151714`、玻璃 `rgba(34,38,33,.58)`、TabBar 同色，FAB `#567055` |
| 降低透明度（`html.cl-solid-material`） | 只沿用 tokens 已有机制，未另建 | 挂类后玻璃 `rgba(255,255,255,.58)` → **`rgb(255,255,255)`** |
| 安全区 | 顶栏 `top: safe-top + 8`；TabBar `bottom: 14 + safe-bottom`；Sheet footer `safe-bottom + 8`；页面左右 `max(gutter, safe-left/right)`；内容上下用公式 | 契约测试断言各组件引用 `--cl-safe-*` / `--cl-sheet-top` |
| iOS 18 / 27 兼容 | 只用 `env()`、`100dvh`（带 `100vh` 兜底）、`-webkit-backdrop-filter`、原生 `<dialog>`(iOS 15.4+)、`overscroll-behavior`(iOS 16+)；**无** `navigator.vibrate`、无 UA 嗅探、无 Background Sync、无 `prefers-reduced-transparency` | 契约测试 forbid 列表；`color-scheme` 仍按 1.4.1 决定留到 1.4.3 |
| 桌面兼容 | `.cl-page/.cl-topbar/.cl-tabbar` 全部 `max-width: 680` 居中 | 1440×900：页面 x=380、宽 680；TabBar 652×64 居中 |

---

## 4. 测试结果

```
$ npm test
 Test Files  12 passed (12)
      Tests  96 passed (96)        # 1.4.1 的 61 + 本轮 35

$ npx vue-tsc -b
tsc exit=0

$ npm run build
dist/assets/index-D7gl-2Lf.css      33.33 kB │ gzip:  7.58 kB   # 1.4.1 为 23.33 / 5.98
dist/assets/index-DWEcrC3j.js      235.58 kB │ gzip: 84.88 kB   # 1.4.1 为 230.70 / 83.11
PWA v0.21.2  generateSW  precache 11 entries (308.85 KiB)
```

**本轮新增的 35 个用例分布**：MonthStepper 4、AppTabBar 5、BottomSheet 7、外壳契约 16、date 扩展 3。

关键断言（都有实际行为支撑，不是凑数）：

- 月份边界：`2026-01 + (-1) = 2025-12`、`2026-12 + 1 = 2027-01`、`2026-06 + 12 = 2027-06`、`2026-03 + (-14) = 2025-01`；非法键 `2026-1` / `2026-13` 抛错。
- BottomSheet：`open` 状态 → `<dialog open>` + `html.cl-sheet-open`；取消/遮罩/Esc 三条路径的 `close` 原因分别是 `cancel/backdrop/esc`；form 变体点遮罩**不**关；父组件改回 `open=false` 后 `<dialog>` 关闭、滚动锁解除、`closed` 只发一次。
- TabBar：`/statistics` 只高亮「统计」并带 `aria-current=page`；`/` 不会误高亮其它 tab；FAB 只发 `add` 不发导航。
- 契约：新样式层/组件样式 0 处硬编码颜色、0 处 `!important`、0 处暗色媒体查询、0 处重复 token；`backdrop-filter` 只出现在 `.cl-glass-*` 规则里；`base.css` 里 5 条 `@import` 的顺序被断言。

**没有做的测试**：真机上的模糊观感、Safari 地址栏伸缩、`visualViewport` 键盘联动（1.4.4 才需要）、VoiceOver 朗读顺序 —— 这些只在真机验，不用截图伪造。

---

## 5. 响应式与几何实测（headless Chrome + CDP，数据来自 `getBoundingClientRect`）

| 档位 | 视口 | 品牌胶囊 | 月份胶囊 | TabBar | FAB | 横向溢出 | 模糊面积 | console |
|---|---|---|---|---|---|---|---|---|
| 紧凑 | 375×812 | 104×44 @x16 | 202×44 @x157 | 347×64 @x14 | 54×54 | 无（375=375） | 11.71% | 0 error |
| 主设计 | 390×844 | 104×44 @x20 | 202×44 @x168 | **362×64 @x14** | **54×54** | 无（390=390） | **11.12%** | 0 error |
| 主设计·深色 | 390×844 | 同左 | 同左 | 同左 | 同左 | 无 | 11.12% | 0 error |
| 大屏 | 430×932 | 104×44 @x22 | 202×44 @x206 | 402×64 @x14 | 54×54 | 无（430=430） | 9.77% | 0 error |
| 桌面 | 1440×900 | 104×44 @x402 | 202×44 @x836 | 652×64 @x394 | 54×54 | 无（1440=1440） | 4.26% | 0 error |

- 顶部距：`safe-top + 8`（真机 iPhone 12 safe-top=47 → **55**；headless 无刘海侧为 8）。tabbar 底距：`14 + safe-bottom`（真机 = 48）。
- 内容首行 y = 68（safe-area=0）/ 115（iPhone 12）；tabbar 顶 = 766、底 = 830（390 档）。
- 内容滚动：`.cl-scroll` 1108 高内容在 844 视口内滚动，`document.scrollY` 恒 0（无文档级滚动/穿透）；顶栏与 TabBar 的 y 在滚动后不变。最后一行底部 733 < TabBar 顶 766，不被压住。
- 截图：[`screens/p142-390x844-light.png`](screens/p142-390x844-light.png)、[`p142-390x844-dark.png`](screens/p142-390x844-dark.png)、[`p142-375x812-light.png`](screens/p142-375x812-light.png)、[`p142-430x932-light.png`](screens/p142-430x932-light.png)、[`p142-1440x900-light.png`](screens/p142-1440x900-light.png)、[`p142-statistics-390-light.png`](screens/p142-statistics-390-light.png)、[`p142-settings-390-light.png`](screens/p142-settings-390-light.png)、[`p142-record-390-light.png`](screens/p142-record-390-light.png)

**交互实测（同一 390×844 会话）**

| 操作 | 结果 |
|---|---|
| 点月份胶囊「‹」 | 顶栏标签 → `2026年11月`，页内数据 → 0 笔，出现绿点，`aria-label="2026年11月，非当前月，回到本月"` |
| 点月份标签（非本月） | 回到 `2026年12月`，6 笔记录恢复，绿点消失 |
| 点「统计」tab | URL → `/statistics`，激活项 = 统计，顶栏月份保持 `2026年12月` |
| 点 FAB | URL → `/record`，`cl-app--bare` 生效，顶栏与 TabBar 均不渲染 |
| 浏览器返回 | 回到 `/statistics`，TabBar 恢复 |
| 挂 `html.cl-solid-material` | TabBar/胶囊背景 → `rgb(255,255,255)`（实色） |
| 滚动 300px | `scrollTop 264`（到底）、`window.scrollY 0`、TabBar y 不变 |

---

## 6. 已知问题

### 阻断问题：**无**

### 非阻断问题（按影响排序）

| # | 问题 | 影响 | 计划 |
|---|---|---|---|
| N1 | **新增 2 个 devDependency** + 锁文件变化 | 需要你确认是否接受；不影响生产包 | 你确认；不接受可 `npm uninstall -D` |
| N2 | `BottomSheet` 目前**没有挂载点**（`/record` 仍是全屏页） | 组件的生产 CSS/JS 暂不进构建产物（被 tree-shake） | 1.4.4 接嵌套路由时接线 |
| N3 | Sheet 只做了**进入**动画（420ms 上滑 + 遮罩 200ms 淡入），**退场动画**与**抓手拖拽关闭**未实现 | 关闭是瞬时的，无下滑手势 | 1.4.4（与键盘联动一起做） |
| N4 | 月份胶囊实测 **202×44**（设计稿 176×44，因中文月份字宽差异）；模糊面积 11.12% 略高于设计估算 10.16% | 观感正常，仍远低于 25% 上限 | 1.4.3 评估是否压到 176（会挤压 375 档留白） |
| N5 | 旧页面组件仍是旧样式：`账本/统计` 的卡片与 29px 标题、记账页键帽 42 高、列表删除按钮 **11×21** | 触控与视觉未达标，但属页面范围 | 1.4.3 / 1.4.4 随页面替换 |
| N6 | 顶栏「本地存储 · 私密账本」副标题被移除（D5） | 少一处隐私提示 | 你确认是否补到设置页 |
| N7 | 仍**未**声明 `color-scheme: light dark`（1.4.1 的 C5） | 深色下日期输入框/滚动条仍是浅色原生外观 | 1.4.3 随账本页迁移一起加并验收 |
| N8 | `theme-color` 仍只有浅色 | 深色下 Safari 地址栏颜色不跟随 | 1.4.5 |
| N9 | headless 无刘海（safe-area=0），截图里胶囊顶在 8px；真机为 55px | 截图与真机略有差异 | 见 §7 真机验收 |
| N10 | 旧 `base.css` 里 `.tabbar/.topbar/.app-shell` 等规则已无引用但未删除 | 构建 CSS 多 ~3KB（gzip ≈1KB） | 1.4.7 清空 |

---

## 7. iPhone 12 真机验收步骤（Safari + 主屏幕 PWA）

```bash
cd /Users/xuweidong/www/caelum/caelum-ledger
npm run dev -- --host 0.0.0.0
# 终端打印的 Network 地址即真机入口，例如 http://192.168.2.94:5173/caelum-ledger/
```

1. **同一 Wi-Fi** 下用 iPhone 12 Safari 打开 Network 地址（iOS 18+）。
2. **顶部胶囊**：品牌胶囊距屏幕顶应为 55pt 左右（刘海下缘留白），不被灵动岛/刘海遮住；月份胶囊与品牌胶囊不重叠；点「‹/›」月份立即切换，页内列表同步刷新；切到上月时胶囊出现绿点、点月份文字回到本月。
3. **悬浮 TabBar**：距 Home Indicator ≈ 48pt；点三个 tab 均能切换且底栏不闪烁；FAB 记一笔进入记账页后**顶栏与 TabBar 消失**（全屏记账页）；从记账页「取消」回到账本，底栏恢复。
4. **滚动**：账本页滑动时只有内容区滚动，顶栏与 TabBar 固定不动；滚到底最后一行不被 TabBar 挡住；**无整页回弹**（body 不滚动）。
5. **深色**：系统切深色，玻璃胶囊/TabBar 变深色玻璃，FAB 变深绿，正文对比度正常；切回浅色无残留。
6. **降低透明度**：Safari 网页检查器给 `<html>` 加 `cl-solid-material`，三处玻璃应变纯色（浅 `#FFFFFF` / 深 `#1E211D`）且布局无位移。
7. **模糊观感**：把账本列表滚到月份胶囊下方，胶囊后的内容应是柔和模糊（不是透明穿透）；滚动时观察是否掉帧（iPhone 12 上应稳定；若掉帧，把 `--cl-blur-nav` 从 20 降到 12 再测）。
8. **PWA**：分享 →「添加到主屏幕」，从主屏幕启动确认全屏（无 Safari 地址栏）时顶栏不被状态栏遮挡、底部不被 Home Indicator 遮挡；断网后重开应能进入（Service Worker 缓存）。
9. **退出/返回**：记账页用系统返回手势 → 回到账本；TabBar 焦点/点击状态正确。
10. 打开 Safari 网页检查器 Console，确认 0 error。

---

## 8. Git 状态

- 是否修改文件：**是**（新增 13 个文件、修改 8 个文件，含 `package.json` / `package-lock.json`）
- 是否暂存：**否**（`git diff --cached` 为空）
- 是否提交：**否**
- 是否推送：**否**（`main` 仍只领先 `origin/main` 1 个提交，即 1.4.1 的 `5bef907`）
- 是否部署：**否**
- `design/phase-1.3/`、`design/phase-1.4/` 仍为 **untracked 且未暂存**（本轮只新增 `design/phase-1.4/02-shell-report.md` 与 8 张截图）

---

## 9. Phase 1.4.3（账本页，M1 终点）实施建议

1. **先接组件再改样式**：`HeroCard`（`--cl-material-green`，零模糊）→ `DayGroup` + `TransactionRow`（整行 62 高、`aria` 完整）→ `EmptyState`（`components.css` 反馈类，不建 .vue）。
2. **删旧样式要成块删**：账本页迁移完就删掉 `base.css` 里 `.summary-card/.transaction-row/.day-group/.empty-state/.floating-add/.month-switch/.month-label/.heading-row/.page/.app-shell` 中仅被账本使用的部分；删除前先 `grep` 确认其它页面未引用。
3. **顺手修 3 个已知欠账**：`color-scheme: light dark`（N7）、月份胶囊宽度（N4）、列表删除按钮的触控区（N5；新设计把删除放编辑态）。
4. **保持月份契约不变**：账本页继续 `useHeaderMonth()`，只是把「页内旧月份条」整块删掉；`MonthStepper` 不改接口。
5. **为 1.4.4 铺路**：现在 `isBare` 是 `route.path === '/record'` 的硬判断；1.4.4 改嵌套路由时把它换成 `route.meta.overlay`，并把 `BottomSheet` 作为 `/record` 的渲染目标（`08 §2.3` 的备用方案也要准备）。
6. **M1 真机门槛**：账本页 + 悬浮导航 + 顶部胶囊在 iPhone 12 上跑真实 IndexedDB 数据；模糊 ≤25%（只 3 处）、正文 17px、触控 44pt 全达标后，再进 1.4.4。

---

## 10. 状态

- 改动：已改 8 个文件 + 新增 13 个文件（未提交）
- 提交：未提交
- 推送：未推送
- 发布：未发布
- 后台任务：Vite dev server 与 headless Chrome 仍在运行（仅用于本地截图与实测，可随时停止）

---

## 11. 1.4.3 收尾追加：用户已拍板的决策（2026-12-13）

> 本节为**追加**，§0–§10 保留原样作为历史记录。决策全文见 [00-decisions-and-mapping.md](00-decisions-and-mapping.md) §6。

### 11.1 FAB：确认 + 对壳的影响

| 决策 | 内容 | 对 1.4.2 外壳的影响 |
|---|---|---|
| F1/F2 | FAB 是全局一级操作入口，三个主页统一放在 TabBar 中央 | `AppTabBar` 的结构**不改**（54×54 中央加号保留） |
| F3 | FAB 始终 = 新增账单 | 1.4.4 起 `@add` 从 `router.push('/record')` 改为「打开记账 Sheet」，其余不变 |
| F4 | 空账本隐藏 FAB、用中央「记一笔」；记账态隐藏主导航 | `App.vue` 的 `showFab`（`ledgerEmpty`）与 `isBare` 逻辑**保留**；1.4.4 把 `isBare` 从 `route.path === '/record'` 换成 `route.meta.overlay` |

### 11.2 §6 已知问题的状态更新

| 原编号 | 原问题 | 最新状态 |
|---|---|---|
| N2 | `BottomSheet` 无挂载点、被 tree-shake | **仍在**；1.4.4 接嵌套路由 + form Sheet 后进入构建产物（[05-phase-1.4.4-plan.md](05-phase-1.4.4-plan.md)） |
| N3 | Sheet 只有进入动画，无退场/拖拽关闭 | **确认补齐**（1.4.4 必做）：退场 320ms、抓手拖拽关闭、`prefers-reduced-motion` 归零 |
| N4 | 月份胶囊 202（设计 176） | **已收口**：1.4.3 优化到 **186**，用户确认保留，不再压缩 |
| N5 | 旧页面仍是旧样式 | **部分完成**：账本页已迁移（1.4.3）；记账页 = 1.4.4；统计/设置 = 1.4.5 及以后 |
| N6 | 顶栏「本地存储 · 私密账本」副标题被移除（D5） | **保持移除**。若要恢复，建议放设置页「关于」分组（1.4.5），需你点头 |
| N7 | 未声明 `color-scheme: light dark` | **仍缺**：本轮只读审查确认 `src/` 无 `color-scheme:` 声明。影响深色下原生日期选择器/滚动条外观 → 建议排进 1.4.4 或 1.4.5（改动小、风险低，但属行为变化，需你同意） |
| N8 | `theme-color` 只有浅色 | 仍在；1.4.5 与深色主题联动时一起处理 |
| N9 | headless 无刘海，胶囊顶在 8px（真机 55px） | 仍需真机确认，见 [04-iphone-acceptance.md](04-iphone-acceptance.md) A-1 |
| N10 | `base.css` 死规则未删 | **仍在，已本轮只读复核**：无组件引用的选择器为 `.app-shell` / `.topbar` / `.brand` / `.brand-mark` / `.privacy-note` / `.tabbar` / `.nav-icon` / `.add-tab` / `.update-banner`（`.update-banner` 仅 App.vue 用新类 `.cl-update-banner`，旧类无引用）。计划 1.4.7 统一清理，本轮不删（避免与页面迁移混在一个提交里） |

### 11.3 与设计文档的残留出入（1.4.4 前须知）

| 出入 | 说明 | 处理 |
|---|---|---|
| `design/phase-1.3/05-components.md` §11.8 要求 Sheet 打开时**露出**两枚顶部胶囊 | 用户 F4 要求「进入记账页隐藏主导航」 | **按 F4 执行**：Sheet 打开期间隐藏顶栏与 TabBar；与 §11.8 的差异已标在 1.4.4 方案 D1 |
| 同文件 §11.6 要求 Sheet 打开时背景 `html.cl-sheet-open { overflow: hidden }` | 1.4.2 的 `BottomSheet` 已实现滚动锁 | 保持，不动 |

### 11.4 本轮回归（自动化）

```
$ npm test          → 15 files / 128 tests passed
$ npx vue-tsc -b    → exit 0
$ npm run build     → dist CSS 39.19 kB (gzip 8.08) / JS 240.18 kB (gzip 86.63) / PWA precache 11
```

### 11.5 状态（追加）

- 改动：本轮**未改** `src/`、`tests/`、`package*.json`；只在 `design/phase-1.4/` 追加文档
- 提交：未提交
- 推送：未推送
- 发布：未发布
- 后台任务：无（§10 提到的 dev server / headless Chrome 均已停止）
