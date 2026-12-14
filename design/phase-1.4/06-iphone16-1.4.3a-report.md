# 06 · Phase 1.4.3a 真机问题修复报告（iPhone 16 顶部留白 + TabBar 选中态）

> **阶段**：1.4.3a（1.4.3 之后、1.4.4 之前）—— 只修 iPhone 16 真机反馈的两个问题，不重做整体 UI。
> **起点**：`main` @ `5bef907` + 工作区未提交的 1.4.2/1.4.3 改动；本轮不 commit / push / deploy。
> **结论**：两项问题均已修复；15 个测试文件 / **131 用例**全绿；`vue-tsc` 0 错误；生产构建通过；headless 模拟实测无横向溢出、0 console error、玻璃仍恰好 3 处。**真机待复验**（headless 无法读取 iOS 真实安全区，见 §8）。

---

## 1. 问题一：顶部安全区留白

### 1.1 检查结论（先排除三种“假原因”）

| 检查项 | 结论 |
|---|---|
| `viewport-fit=cover` | ✅ 正确。`index.html:5` 为 `width=device-width, initial-scale=1, viewport-fit=cover`，无需改 |
| `env(safe-area-inset-top)` 是否被重复叠加 | ❌ **没有重复相加**：顶栏 `top` 与 `.cl-page` 的 `padding-top` 各自引用一次 safe-top，数学上只加了一次 |
| `AppTopBar` fixed 定位 | ✅ 合理（fixed + `pointer-events: none` 容器 + 胶囊接事件），问题在偏移量 |
| `.cl-page` / `.cl-scroll` 预留 | ✅ `.cl-scroll` 无 padding；`.cl-page` 用公式。问题在公式里写死了 `+8` 与 `+16` |
| 真实根因 | **固定呼吸量在灵动岛机型上叠加过多**：顶栏上沿 = `safe + 8`、首屏内容 = `safe + 8 + 44 + 16`。iPhone 16 安全区 59 → 顶栏 67、内容 127、Hero 202。59pt 安全区本身已含灵动岛下方留白，再叠 8 + 16 就显得空。且“顶栏偏移”和“内容预留”分两处维护，容易漂移 |

### 1.2 修复方式（单点来源 + 公式化）

| 变更 | 内容 |
|---|---|
| 新增 token | `--cl-topbar-inset: max(var(--cl-safe-top), var(--cl-space-1))`（安全区与 4px 取大）<br>`--cl-topbar-gap: var(--cl-space-3)`（顶栏与首屏内容间距 12px） |
| `AppTopBar.vue` | `top: calc(var(--cl-safe-top) + var(--cl-space-2))` → **`top: var(--cl-topbar-inset)`** |
| `layout.css` | `.cl-page` 上预留 → **`calc(var(--cl-topbar-inset) + var(--cl-nav-height) + var(--cl-topbar-gap))`**，与顶栏共用同一 token |
| Safari / PWA 区分 | **同一公式按 `env()` 自动区分**：浏览器模式 safe-area=0 → 4px 呼吸；PWA 独立模式 safe-area=47/59 → 直接贴安全区下沿。不用负 margin、不写机型尺寸、不加第二套 media query |

### 1.3 实测（headless Chrome + 注入 `--cl-safe-*` 模拟真实安全区）

| 场景 | 安全区 | 顶栏 y（前→后） | 内容起点 y（前→后） | Hero y（前→后） | 胶囊→内容间距 |
|---|---|---|---|---|---|
| **iPhone 16 · PWA**（393×852） | 59 / 34 | 67 → **59**（−8） | 127 → **115**（−12） | 202 → **190** | 16 → **12** |
| **iPhone 16 · Safari**（393×852） | 0 / 0 | 8 → **4**（−4） | 68 → **60**（−8） | 143 → **135** | 16 → **12** |
| **iPhone 12 · PWA**（390×844） | 47 / 34 | 55 → **47**（−8） | 115 → **103**（−12） | 190 → **178** | 16 → **12** |
| 375×812（浏览器） | 0 / 0 | 8 → **4** | 68 → **60** | 143 → **135** | 16 → **12** |
| 390×844（浏览器） | 0 / 0 | 8 → **4** | 68 → **60** | 143 → **135** | 16 → **12** |
| 430×932（浏览器） | 0 / 0 | 8 → **4** | 68 → **60** | 143 → **135** | 16 → **12** |

- 顶栏高度仍 44、胶囊尺寸不变（品牌 104×44、月份 186×44）；两胶囊间距 63px（393）不变。
- TabBar / FAB 完全未动：iPhone 16 上仍为 TabBar `y 740–804`、FAB `54×54 @217,745`。
- 横向溢出：全部档位 `scrollWidth == innerWidth`；玻璃元素仍 **3 个**（模糊面积 10.78% / 10.91% / 11.48% / 9.60%，未变）。

---

## 2. 问题二：TabBar 选中状态不明显

### 2.1 修复前

选中项只有**颜色**（`#526B54`）与字重（600）两个差异，背景透明；对比度够但“扫一眼找当前页”不够快。

### 2.2 修复后（形状 + 颜色 + 字重三重差异）

| 项 | 实现 | 浅色 | 深色 |
|---|---|---|---|
| 选中背景 | `.cl-tab::before` 圆角块（`inset: 8px`、`border-radius: 16px`、1px 内描边） | bg `#E4EADE`（green-100）/ border `#CBD8C2` | bg `#2F4032`（green-200）/ border `#455A47` |
| 选中图标 | `currentColor` → `--cl-accent` | `#526B54` | `#A9C0A1` |
| 选中文字 | 品牌绿 + `font-weight: 600` | `#526B54` / 600 | `#A9C0A1` / 600 |
| 未选中 | 中性灰 + `font-weight: 500` | `#6E7367` / 500 | `#8F9587` / 500 |
| 动效 | `opacity 0→1` + `scale(.92→1)`，200ms（`--cl-dur-state`） | 同 | 同 |
| 减少动态效果 | `--cl-dur-state` 在 `prefers-reduced-motion` 下归零 → 实测 `transitionDuration: 0s`，选中块仍然显示 | ✅ | ✅ |

**没有改动的部分**：TabBar 高 64、底部安全区 `bottom: calc(14 + safe-bottom)`、Tab 命中区（95×62 / 94×62 / 89×62 / 107×62，均 ≥44）、FAB 54×54 位置与层级、路由激活机制（`RouterLink` 的 `active-class` + `aria-current`）、DOM 结构（背景用伪元素，不加节点、不加读屏噪音）。

### 2.3 对比度（按合成后的实际底色计算）

| 项 | 浅色 | 深色 |
|---|---|---|
| 选中文字 / 选中底色 | **4.77:1** | **5.65:1** |
| 未选中文字 / TabBar 玻璃底 | 4.70:1 | 5.34:1 |
| 选中块 / TabBar 底（描边辅助） | 1.18（描边 1.43） | 1.49（描边 2.20） |

> 说明：选中块刻意保持“低饱和浅绿”，底块自身的对比度低于 3:1 的 UI 边界建议值；状态由**背景块 + 描边 + 品牌绿 + 字重**四重表达，不依赖单一颜色。若评审要求描边达到 3:1，可把描边换成 green-500（会明显变重），需另行确认。

---

## 3. 变更清单（仅两个问题涉及的必要文件）

| 文件 | 变更 |
|---|---|
| `src/styles/tokens.css` | +12 行：`--cl-topbar-inset` / `--cl-topbar-gap`（含说明）；浅色 `--cl-tab-active-bg/border`；深色同名覆盖 |
| `src/components/AppTopBar.vue` | top 偏移改用 `--cl-topbar-inset`（1 行 + 注释） |
| `src/styles/layout.css` | `.cl-page` 上预留公式改为与顶栏共用 token（1 处 + 注释） |
| `src/components/AppTabBar.vue` | +23 行：`position/isolation` + `::before` 选中块与过渡（含减少动效说明） |
| `tests/unit/shell-contract.test.ts` | 2 处契约更新（顶栏 token、上预留公式）+ 新增 2 个用例（安全区单源、选中态形状/深浅 token/FAB 不变） |
| `tests/unit/app-tab-bar.test.ts` | +1 用例：选中态不改变 DOM 结构 |
| `design/phase-1.4/04-iphone-acceptance.md` | A-1 预期值更新为 `max(safe-area, 4px)`（iPhone 12 ≈47 / iPhone 16 ≈59 / 浏览器 4） |
| 截图 | `design/phase-1.4/screens/p143a-{before,after}-*.png` 共 16 张 |

**未改动**：IndexedDB Schema、账单业务逻辑、金额计算/数据格式、路由结构（`main.ts`）、`BottomSheet`、PWA 配置（`index.html` / `vite.config.ts` / manifest）、`package.json`、任何其他页面。

---

## 4. 验证

```
$ npm test        → Test Files 15 passed (15) / Tests 131 passed (131)   # 1.4.3 为 128，本轮 +3
$ npx vue-tsc -b  → exit 0
$ npm run build   → CSS 39.91 kB (gzip 8.20)  [+0.72 kB / +0.12 gzip]
                    JS 240.18 kB (gzip 86.63) [不变]；PWA precache 11 (319.76 KiB)
```

headless 交互实测（393×852 · 模拟 iPhone 16 · 安全区 59/34）：

| 操作 | 结果 |
|---|---|
| 初始 `/` | 账本选中，`aria-current=page`，FAB 存在 |
| 点「统计」 | URL `/statistics`，统计选中 + `aria-current`，顶栏/TabBar 仍在 |
| 点「设置」 | URL `/settings`，设置选中 + `aria-current` |
| 点 FAB | `/record` 进入 bare，顶栏与 TabBar 均不渲染 |
| 浏览器返回 | 回到 `/settings`，导航恢复，`window.__errs` 为空 |
| 全流程 console | **0 error**（measure/verify 两轮 `errors: 0`） |

---

## 5. 截图（`design/phase-1.4/screens/`）

| 对比 | 浅/深 | 文件 |
|---|---|---|
| iPhone 16 PWA 账本 | 浅 | `p143a-before-iphone16-pwa-light.png` → `p143a-after-iphone16-pwa-light.png` |
| iPhone 16 PWA 账本 | 深 | `p143a-before-iphone16-pwa-dark.png` → `p143a-after-iphone16-pwa-dark.png` |
| iPhone 16 Safari 账本 | 浅 | `p143a-before-iphone16-safari-light.png` → `p143a-after-iphone16-safari-light.png` |
| iPhone 16 PWA 统计（中间 Tab 选中） | 浅 | `p143a-before-iphone16-pwa-statistics-light.png` → `p143a-after-...` |
| iPhone 16 PWA 设置（右侧 Tab 选中） | 浅 | `p143a-before-iphone16-pwa-settings-light.png` → `p143a-after-...` |
| iPhone 16 PWA 统计 | 深 | `p143a-before-iphone16-pwa-statistics-dark.png` → `p143a-after-...` |
| 375×812（仅改后） | 浅 | `p143a-after-375x812-light.png` |
| 390×844（仅改后） | 浅 | `p143a-after-390x844-light.png` |
| 430×932（仅改后） | 浅 | `p143a-after-430x932-light.png` |
| iPhone 12 PWA（仅改后） | 浅 | `p143a-after-iphone12-pwa-light.png` |

> 说明：headless 截图中的顶部一段空白是**注入的安全区值**（模拟状态栏/灵动岛区域），并非页面 padding。真实 iPhone 上这一段由系统状态栏/灵动岛占据。

---

## 6. 限制与待真机确认

| # | 事项 | 说明 |
|---|---|---|
| L1 | headless 无法读取 iOS 真实 `env(safe-area-inset-*)` | 本轮用注入 `--cl-safe-top/bottom`（59/34、47/34、0/0）模拟；数值来源为 iPhone 16 / 12 的公开安全区（59/34、47/34），真机需复核 |
| L2 | `display-mode: standalone` 无法在 headless 中模拟 | `Emulation.setEmulatedMedia` 不接受 `display-mode`（实测 `matchMedia` 仍为 false）。本次公式只依赖安全区、不依赖媒体查询，因此不影响结论；PWA 独立模式仍以真机为准 |
| L3 | Safari 浏览器模式的真实可用高度 | 浏览器模式用「安全区 = 0/0」模拟，未扣除 Safari 地址栏/工具栏高度；真机上首屏内容会更靠下（属浏览器 chrome，不是页面 padding） |
| L4 | iOS `apple-mobile-web-app-status-bar-style=default` 下独立模式的安全区值 | 若系统给的是 0（内容位于状态栏下方），本公式会退化为 4px 呼吸（与浏览器模式一致），不会侵入灵动岛；若为 59，则贴 59。两种都不会过度留白，**真机确认实际值即可** |
| L5 | 选中块边界对比度 | 见 §2.3：底块 1.18/1.49，靠描边与字重补足；若评审要求 3:1，需要把描边加深（会偏离“低饱和”），待确认 |
| L6 | 本轮未 commit | 按 Git 要求保持工作区，未提交/推送/部署 |

---

## 7. 约束遵守

- ✅ 未改 IndexedDB Schema / 账单业务逻辑 / 金额计算与数据格式
- ✅ 未改路由结构（`main.ts`）、`BottomSheet`、PWA 配置（`index.html`、`vite.config.ts`、manifest）
- ✅ 未引入任何依赖（`package.json` / lock 未动）
- ✅ 未启动 1.4.4（`/record` 仍是全屏页，BottomSheet 未接入）
- ✅ 未使用负 margin、未写死 iPhone 机型尺寸；Safari/独立模式用同一 `env()` 公式自动区分
- ✅ 触控区域：Tab 命中区 89–107 × 62（≥44），FAB 54×54，TabBar 高度与底部安全区不变
- ✅ 深色只走 tokens（新增 token 在深色 media 中覆盖，组件零 `prefers-color-scheme`）
- ✅ 玻璃仍恰好 3 处，模糊面积未变；`backdrop-filter` 白名单未破
- ✅ 未 commit / push / deploy

---

## 8. Git 状态

- 修改文件：`src/styles/tokens.css`、`src/components/AppTopBar.vue`、`src/styles/layout.css`、`src/components/AppTabBar.vue`、`tests/unit/shell-contract.test.ts`、`tests/unit/app-tab-bar.test.ts`（6 个，均在未提交工作区内）
- 文档：`design/phase-1.4/04-iphone-acceptance.md` 更新 A-1；本报告新增；截图 16 张（`design/` 仍 untracked）
- 暂存：否　·　提交：否　·　推送：否　·　发布：否
- HEAD：`5bef907`（领先 `origin/main` 1 个提交，与轮次开始一致）

