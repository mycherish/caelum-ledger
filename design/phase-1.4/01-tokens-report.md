# 01 · Phase 1.4.1 实施报告（Design Tokens 入库）

> **阶段**：Phase 1.4.1（= `08-handoff-plan.md` 的 1.4.0「Tokens 入库与样式基线」，编号对照见 [00-decisions-and-mapping.md](00-decisions-and-mapping.md) §1）
> **目标**：把定稿 Tokens 接进项目，**但不改变任何现有视觉**；为 1.4.2 的组件层提供唯一色彩/尺寸来源。
> **结论**：完成。61 个单测全绿、类型检查通过、构建通过、四条路由全部正常挂载、**改动前后截图 SHA-256 逐字节一致**。

---

## 1. 改动文件（3 个）

| # | 文件 | 类型 | 规模 | 内容 |
|---|---|---|---|---|
| 1 | `src/styles/tokens.css` | **新增** | 332 行 / 12,383 字节 | 定稿 Design Tokens v1.1，与 `design/phase-1.3/tokens.css` **字节完全一致**（`diff -q` 无输出） |
| 2 | `src/styles/base.css` | 修改 | 1 行插入（仍为 2 行 / 9.6 KB） | 文件**首行**插入 `@import './tokens.css';`，其余一字未动 |
| 3 | `tests/unit/tokens.test.ts` | **新增** | 156 行 / 9 个用例 | Token 契约测试（见 §3.3） |

```
$ git status --short
 M src/styles/base.css
?? src/styles/tokens.css
?? tests/unit/tokens.test.ts
?? design/phase-1.3/      # 设计稿，历史遗留 untracked
?? design/phase-1.4/      # 本轮新增报告与截图

$ git diff --stat
 src/styles/base.css | 1 +
 1 file changed, 1 insertion(+)
```

未改：`src/**/*.vue`、`src/main.ts`、`src/router/`、`src/domain/`、`src/repositories/`、`src/services/`、`index.html`、`vite.config.ts`、`package.json`、`tests/` 既有用例、IndexedDB schema、账单数据格式。未引入任何依赖。

---

## 2. 开发前检查：11 条冲突 / 风险（照实记录）

| # | 发现 | 影响 | 本轮处理 | 后续 |
|---|---|---|---|---|
| **C1** | 08 计划写「`base.css` 仅追加（append）`@import './tokens.css';`」，但 CSS 规范要求 `@import` 必须位于所有规则之前；而 `base.css` 原本是**单行**压缩样式，追加到末尾会**整条失效且不报错** | 若照文档写，tokens 静默不生效 | **改为插入第 1 行**（唯一的合法位置），其余内容不动 | 已在本报告与 00 §5 记录，建议后续把 08 §3.2 的措辞改为「前置」 |
| **C2** | 阶段编号错位：你的 1.4.1/1.4.2/1.4.3 ↔ 08 文档的 1.4.0/1.4.1/1.4.3a | 沟通与验收对不上 | 建立映射表（00 §1），**未改 08 正文**（内部引用太多，重编号风险大） | 施工一律用你的编号 |
| **C3** | 旧变量 `--ink/--muted/--line/--paper/--green/--green-dark/--soft` 与新的 `--cl-*` 命名空间**并存** | 迁移期双源，可能出现「改了 token 但旧页面没变」 | 两者命名无冲突，本轮零影响 | 旧变量随页面迁移逐块删除，1.4.7 清空 |
| **C4** | `base.css` 末尾自带一段 `@media (prefers-color-scheme: dark)`（硬编码色值），与 tokens 的深色语义层**双源** | 若新组件再写暗色媒体查询，会出现两套深色规则打架 | 本轮不动（它只作用于旧类名，互不干扰） | **新组件禁止写暗色媒体查询**（写入 00 §5） |
| **C5** | tokens 未声明 `color-scheme: light dark` | 不声明 → 原生控件（日期输入框、滚动条）保持浅色外观 | **故意不加**：加了会改变现有页面的原生控件观感，属视觉变更，违反「1.4.1 零视觉改动」 | 1.4.3 随账本页迁移一起加，并纳入验收 |
| **C6** | `--cl-green-700` 在**深色**下是浅苔绿**文字**色 `#A9C0A1`；拿它当实心块背景会得到浅绿块 | 1.4.2 最容易踩的坑（主按钮、FAB、选中态） | tokens 注释已标注；写入 00 §5 硬约束 | 1.4.2 code review 检查项：实心绿必须 `--cl-accent-fill` |
| **C7** | `index.html` 的 `theme-color` 只有浅色 `#f6f6f3` | 深色下 Safari 地址栏/状态栏仍是浅色 | 不动（属 1.4.5 设置页范畴） | 1.4.5 加双 meta `theme-color`（media 区分深浅） |
| **C8** | `design/` 目录 untracked，设计源 `design/phase-1.3/tokens.css` 与实现源 `src/styles/tokens.css` 仅靠 `diff` 保持一致 | 未来两边漂移无 CI 守卫 | 本轮用 `diff -q` 人工证明一致 | 建议后续加单测做「设计源 = 实现源」校验（需你确认是否值得） |
| **C9** | tokens 里是否用了 iOS 低版本不支持的 CSS 函数 | 兼容性风险 | **已实测**：`color-mix` / `light-dark` / `oklch` / `:has()` **均为 0 处**；只用 `rgba`/`env()`/`@supports`/`@media`，iOS 18 全支持 | 无 |
| **C10** | 旧 `.app-shell{padding: … 22px}` 与新 `--cl-page-gutter: 22px` | 数值恰好一致，不会错位 | 无动作 | 1.4.2 用 `--cl-page-gutter` 替换硬编码 |
| **C11** | tokens 会不会新增网络请求 | PWA 离线/首屏 | Vite 把 `@import` **内联进同一个 CSS 产物**，仍只有 1 个样式请求（`dist/assets/index-BjX4rzsL.css`） | 无 |

---

## 3. 关键实现说明

### 3.1 `src/styles/tokens.css`（新增，332 行 / 12,383 字节）

分层结构与 04 文档一致：

1. **原始色板**：`--cl-green-50/100/200/300/500/600/700/800/900`、`--cl-paper-0/1/2/3`、`--cl-ink-1/2/3/4`
2. **语义层（浅色，`:root`）**：`--cl-bg`、`--cl-surface`、`--cl-text-1/2/3/4`、`--cl-line`、`--cl-accent`、`--cl-accent-fill`、`--cl-on-accent`、`--cl-danger`、`--cl-warn`、`--cl-scrim`、`--cl-glass-bg`、`--cl-glass-border`、`--cl-material-green` …
3. **深色覆盖**：`@media (prefers-color-scheme: dark)` **只重写语义层**，不动原始色板与尺寸
4. **组件级 token**：`--cl-key-height:48px`、`--cl-key-height-compact:44px`、`--cl-button-height:52px`、`--cl-tabbar-height:64px`、`--cl-tabbar-inset:48px`、`--cl-sheet-top:99px`、`--cl-content-top:115px`、`--cl-content-bottom:124px`、`--cl-hero-min-height:180px`、`--cl-radius-row-icon:13px`、`--cl-toast-duration:2000ms`、`--cl-toast-inset:120px`
5. **字阶体系**：`--cl-fs-*` / `--cl-lh-*` / `--cl-ls-*` / `--cl-weight-*`，正文 `--cl-fs-body:17px`、`--cl-lh-body:24px`
6. **动效**：`120/200/320/420ms` + 三条缓动曲线 + `--cl-press-scale`
7. **降级链**：
   - `@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)))` → 玻璃不透明度提到 `0.96`
   - `html.cl-solid-material` → 应用内「降低透明度」：玻璃变实色（浅 `#FFFFFF` / 深 `#1E211D`）、主卡变实色（浅 `#4A5F4C` / 深 `#2A372C`）

共 **166 个 `--cl-*` 自定义属性**。

### 3.2 `src/styles/base.css`（改 1 行）

```css
@import './tokens.css';                 /* ← 新增，且必须是第 1 行 */
:root{font-family:…;--ink:#242621;…}    /* ← 原第 1 行，之后全文未动 */
```

> 为什么是「首行」而不是文档说的「追加」：CSS 规定 `@import` 只能出现在除 `@charset` / `@layer` 之外的规则之前，否则被浏览器**静默丢弃**。这一步是本次唯一与文档字面不符的地方，属于**修正文档缺陷**，不是偏离方案。

### 3.3 `tests/unit/tokens.test.ts`（新增，9 个用例）

把「Token 契约」变成可回归的断言（读 `src/styles/tokens.css` 原文做静态断言，不依赖 DOM）：

| # | 断言 | 防的是什么 |
|---|---|---|
| 1 | 核心 token 存在（`--cl-bg`/`--cl-surface`/`--cl-text-1`/`--cl-accent`/`--cl-accent-fill`/`--cl-danger`/`--cl-glass-bg`…） | 有人删 token 导致组件全部裸样式 |
| 2 | 深色块只出现「浅色已存在」的 token | 深色里凭空定义新 token（浅色缺失 → 浅色下取不到值） |
| 3 | 12 个必须自适应的语义 token 在深色有独立值 | 漏写深色覆盖（如深色下仍是白卡） |
| 4 | `--cl-fs-body >= 17px` | 正文被改小，违反可读性要求 |
| 5 | `--cl-hit-min`、`--cl-key-height`、`--cl-button-height`、`--cl-tabbar-height` 均 `>= 44` | 触控小于 44pt |
| 6 | `--cl-num-variant === 'tabular-nums'` | 金额数字不等宽（列表跳动） |
| 7 | 安全区一律用 `env(..., 0px)` 兜底 | 非刘海机型取值失败 |
| 8 | 降级链存在（`@supports not` + `cl-solid-material`） | 有人删降级，iOS 老设备/低电量模式下玻璃变透明块 |
| 9 | 全文无 `!important` | 令牌层不允许靠 `!important` 打架 |

---

## 4. 验证证据

### 4.1 单元测试

```
$ npm test
 Test Files  8 passed (8)
      Tests  61 passed (61)      # 原有 52 + 本轮新增 9
   Duration  315ms
```

### 4.2 类型检查

```
$ npx vue-tsc -b
vue-tsc exit=0
```

### 4.3 生产构建

```
$ npm run build
dist/index.html                       1.28 kB │ gzip:  0.61 kB
dist/assets/index-BjX4rzsL.css       23.33 kB │ gzip:  5.98 kB   # tokens 已内联进这一支
dist/assets/index-CVEThwxI.js       230.70 kB │ gzip: 83.11 kB
✓ built in 607ms
PWA v0.21.2  generateSW   precache 11 entries (294.31 KiB)
```

### 4.4 四条路由冒烟（390×844，headless Chrome + CDP）

| 路由 | 挂载 | 文本抽样 | 横向溢出 | 控制台错误 |
|---|---|---|---|---|
| `/caelum-ledger/`（账本） | ✅ | `CAELUM LEDGER · 本地存储 · 私密账本 … 账本 ‹ 2026年12月 ›` | 无（390 = 390） | 0 |
| `/record`（记账全屏） | ✅ | `NEW TRANSACTION 记一笔 · 取消 · 支出/收入 …` | 无 | 0 |
| `/statistics`（统计） | ✅ | `MONTHLY OVERVIEW 统计 · ‹ 2026年12月 ›` | 无 | 0 |
| `/settings`（设置） | ✅ | `PREFERENCES & DATA 设置 · 数据管理 · 备份账本` | 无 | 0 |

> 说明：项目**没有** E2E 框架（无 Playwright/Cypress），也**没有** lint 脚本（`package.json` 无 `lint` 项）。本轮没有为了「跑 E2E/lint」而引入依赖；上表与 §4.7 的截图比对是用 headless Chrome 直接驱动 DevTools 协议完成的，等效于路由级冒烟。

### 4.5 Token 真的生效了吗（`getComputedStyle` 实测）

| Token | 浅色解析值 | 深色解析值 |
|---|---|---|
| `--cl-bg` | `#F6F6F3` | `#151714` |
| `--cl-surface` | `#FFFFFF` | `#1E211D` |
| `--cl-text-1` | `#1C1F1A` | `#ECEEE8` |
| `--cl-accent` | `#526B54` | `#A9C0A1` |
| `--cl-accent-fill` | `#526B54` | `#567055` |
| `--cl-on-accent` | `#F6F6F3` | `#F4F8F1` |
| `--cl-danger` | `#9A4F43` | `#D99182` |
| `--cl-line` | `#E6E5DC` | `rgba(255, 255, 255, .085)` |
| `--cl-glass-bg` | `rgba(255, 255, 255, .58)` | `rgba(34, 38, 33, .58)` |
| `--cl-glass-border` | `rgba(255, 255, 255, .72)` | `rgba(255, 255, 255, .11)` |
| `--cl-material-green` | `rgba(62, 84, 65, .90)` | `rgba(74, 98, 78, .62)` |
| `--cl-fs-body` | `17px` | `17px` |
| `--cl-hit-min` | `44px` | `44px` |
| `--cl-num-variant` | `tabular-nums` | `tabular-nums` |
| `--cl-key-height` / `--cl-button-height` | `48px` / `52px` | 同 |
| `--cl-tabbar-height` / `--cl-sheet-top` | `64px` / `99px` | 同 |
| `--cl-page-gutter` / `--cl-radius-lg` | `22px` / `22px` | 同 |
| `--cl-fs-money-xl` | `44px` | `44px` |

### 4.6 「降低透明度」机制验证（class 生效）

在 `<html>` 上挂 `cl-solid-material` 后重新取值：

| 模式 | `--cl-glass-bg` 前 → 后 | 主卡 `--cl-accent-fill` |
|---|---|---|
| 浅色 | `rgba(255,255,255,.58)` → **`#FFFFFF`** | `#526B54` |
| 深色 | `rgba(34,38,33,.58)` → **`#1E211D`** | `#567055` |

→ 说明降级链的**选择器与覆盖关系是对的**。但请注意：**1.4.1 没有任何组件消费这些 token**，所以此刻「降低透明度」在界面上的视觉效果 = 无。真正的观感要等 1.4.2 建壳、1.4.3 账本页之后才能验收。

### 4.7 视觉零变更证明（最硬的一条）

同一台机器、同一 dev server、同一设备参数，**改动前**（回退掉 tokens 与 `@import`，回到 `a5e3cac`）与**改动后**各截一次图，比较 SHA-256：

| 档位 | 改动前 | 改动后 | 结论 |
|---|---|---|---|
| 390×844 浅色 | `b67def26…5963084a1` | `b67def26…5963084a1` | **字节一致** |
| 390×844 深色 | `476bce42…72c1ea991` | `476bce42…72c1ea991` | **字节一致** |
| 1440×900 浅色 | `c977edce…5dd2d1d2b6` | `c977edce…5dd2d1d2b6` | **字节一致** |

截图见 [`screens/`](screens/)：`p141-390x844-light.png`、`p141-390x844-dark.png`、`p141-1440x900-light.png`。

即：**Tokens 已经进入运行时（§4.5 能取到值），但页面上一个像素都没变** —— 这正是 1.4.1 的验收标准。

---

## 5. 三种显示情形：现在到底能验到哪里

| 情形 | 1.4.1 状态 | 现在能验的 | 什么时候能真看 |
|---|---|---|---|
| **浅色** | ✅ 已接入 | 截图 + 计算值 | 已完成 |
| **深色** | ✅ 已接入 | 截图 + 计算值 | 已完成（但页面仍是旧版深色样式，新深色样式要等 1.4.2/1.4.3） |
| **降低透明度** | ⚠️ **只有机制，没有消费方** | `html.cl-solid-material` 下的 token 覆盖值 | 1.4.2 建壳后看玻璃胶囊/TabBar；1.4.3 看主卡 |

> 换句话说：本轮的「深色 / 降低透明度可用」= **基础设施就绪**，不是「界面已按新规范呈现深色与实色」。后者是 1.4.2 之后的事，我不会提前宣称。

---

## 6. iPhone 12 真机验收（本轮可做的最小集）

本轮**没有可见变化**，真机能验的只有「多了一层样式但没有变慢、没有报错」。若仍想在真机确认，按下面走：

```bash
cd /Users/xuweidong/www/caelum/caelum-ledger
npm run dev -- --host 0.0.0.0
# 终端会打印：  ➜  Network: http://192.168.x.x:5173/caelum-ledger/
```

1. iPhone 12（iOS 18+）Safari 打开 `http://192.168.x.x:5173/caelum-ledger/`（**必须同一 Wi-Fi**；本轮开发机上实测为 `http://192.168.2.94:5173/caelum-ledger/`，你的 IP 可能不同，以 `npm run dev` 打印为准）。
2. 逐页点开：账本 → 记一笔 → 统计 → 设置，确认**与改动前一模一样**、无白屏、无闪烁。
3. 把系统切到深色再切回，确认页面深浅跟随正常（这是**旧版**样式在起作用，属预期）。
4. 打开 Safari 网页检查器 → Console，确认 **0 error**。
5. 若要肉眼确认 token 已生效：网页检查器 → Elements → `<html>` → Styles 里搜 `--cl-bg`，应能看到 `#F6F6F3`（深色 `#151714`）。

> 真机上**不应该**、也不可能看出新设计 —— 那要到 1.4.3（M1）才有东西看。

---

## 7. 本轮未做 / 已知限制（诚实清单）

| 项 | 状态 | 原因 |
|---|---|---|
| 任何新组件、新页面结构 | 未做 | 属 1.4.2 / 1.4.3，本轮只做 Tokens |
| `color-scheme: light dark` | 未加 | 会改变现有原生控件观感 = 视觉变更（C5） |
| `theme-color` 深色值 | 未加 | 属 1.4.5（C7） |
| 「降低透明度」开关 UI | 未做 | 属 1.4.5；本轮只落机制（§4.6） |
| E2E / 视觉回归框架 | 未引入 | 项目无此配置，不引入不必要依赖；本轮用 CDP 脚本等效替代（§4.4 / §4.7） |
| lint | 未跑 | `package.json` 无 lint 脚本（项目从未配置 ESLint） |
| 旧 `base.css` 清理 | 未做 | 迁移策略：页面迁移一块、删一块，1.4.7 清空 |
| 真机性能 / 模糊观感 | 未验 | 尚无模糊消费方 |
| 提交 / 推送 / 部署 | **未做** | 等你逐项授权（G1） |

---

## 8. 开工 1.4.2 前必须知道的 6 件事

1. **`@import` 必须在首行**（C1）——新拆的 `reset/typography/layout/components.css` 也得按依赖顺序**前置**写在 `base.css` 顶部，不能追加到末尾。
2. **实心绿用 `--cl-accent-fill`**，不用 `--cl-green-700`（C6）。
3. **新组件禁止写 `@media (prefers-color-scheme: dark)`**（C4），深色只走 tokens。
4. **`App.vue` 重写会真正改变外观** —— 从 1.4.2 起截图就会与现在不同，所以 1.4.1 的「零视觉变更」证据要留好（§4.7）作为回滚基线。
5. **`.app-shell{max-width:680px}` 与 `--cl-page-max` 要对齐**，别一边用 token 一边留硬编码。
6. **`color-scheme` 建议随 1.4.3 一起加**（C5），届时把「日期输入框 / 滚动条在深色下的原生观感」列入验收项。

---

## 9. 状态

- 改动：已改 3 个文件（`src/styles/tokens.css` 新增、`src/styles/base.css` 改 1 行、`tests/unit/tokens.test.ts` 新增），另新增 `design/phase-1.4/`（本文档 + 00 + 3 张截图）
- 提交：未提交
- 推送：未推送
- 发布：未发布
- 后台任务：无（本轮用于验证的 `npm run dev` 与 headless Chrome 已停止）
