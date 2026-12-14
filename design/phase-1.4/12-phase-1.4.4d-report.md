# Phase 1.4.4d 报告 — iOS PWA 日期行对齐与 Body 滚动验收

> 目标：只修用户真机反馈的两件事——原生日期值在输入框内偏高/居中造成的错位，以及「日期卡被 Footer 截断」的滚动观感；不改 1.4.4c 已定的视觉、交互与架构。
> 结果：日期显示值改为普通 DOM 文本 + 透明原生 date 触发器；Body 滚动几何用 Headless 断言证明「可滚到底、最后一行完整、Footer 不遮挡」。自动化 176 例、Headless 78/78、tsc 0、build 通过；**iOS Safari / PWA 真机仍未验证**。

## 0. 本轮结果摘要

| 项目 | 结果 |
|---|---|
| 问题来源 | 用户两张 iPhone PWA 真机截图（1170×2532，12:19 / 12:23） |
| 修改文件 | 3 个：`src/components/RecordFormFields.vue`、`tests/unit/record-modal.test.ts`、`tests/unit/record-sheet.test.ts`；另新增本报告与 12 张 `p144d-*` 截图 |
| 业务 / 数据 / 路由 / PWA | 未改（无 Schema、金额、备份、路由、SW、manifest 改动） |
| 自动化测试 | 18 文件 / **176 例全绿**（+1 条 1.4.4d 日期契约） |
| vue-tsc | 0 错误 |
| 构建 | 通过：CSS 50.92 kB（gzip 9.65）、JS 251.77 kB（gzip 90.26）、precache 11 项 / 341.84 KiB |
| Headless Chromium | **78/78 断言通过**（上一轮 67 + 11 项日期/滚动专项），0 运行时错误 |
| iOS Safari 真机 | ❌ 未执行 |
| PWA Standalone 真机 | ❌ 未执行 |
| 提交 / 推送 / 部署 | 未提交、未推送、未部署 |

## 1. 真机截图反映的两个问题

用户提供的两张截图均为 iPhone 竖屏、PWA Standalone、浅色模式，Modal 处于新建记账态：

1. **日期行错位（核心问题）**：`日期` 标签垂直居中，但右侧日期值明显贴在 50px 行的顶部，且水平居中；下一行备注的占位文字正常垂直居中、左对齐。两行形成明显基线错位，看起来像「日期掉到格子上面」。
2. **日期卡被 Footer 截断（滚动观感）**：Modal 初始位置（`scrollTop = 0`）时，日期/备注卡的下半部分被底部键盘托盘与 Footer 的渐隐区盖住，看起来像「内容被裁切」。

第二点需要先区分「设计缺陷」与「正常滚动位置」：Sheet 是固定 Header / 固定 Footer + 中间 Body 独立滚动的结构，`scrollTop = 0` 时下方内容本来就应继续延伸、由 Footer 渐隐提示可滚动。因此本轮不改造型，而是用几何断言证明：**Body 可以滚到底、最后一行能完整停在 Footer 上方、Footer 与 Body 相邻不重叠**。

## 2. 根因分析

### 2.1 日期行为什么偏高又居中

`input[type=date]` 在 iOS WebKit 中不是普通文本输入：它内部由 UA Shadow DOM 绘制日期值，值的垂直位置与水平对齐由原生控件决定，不受外层 `height`、`line-height`、`display:flex; align-items:center` 的常规文本布局控制。上一轮虽然加了 `-webkit-appearance: none; appearance: none; text-align: start`，仍无法移动内部值——它在 50px 行里被画在顶部，并保持 UA 的水平居中。

备注是普通 `input[type=text]`，UA 默认垂直居中，所以两行必然对不齐。**问题不在行高、padding 或 flex，而在「让原生 date 控件自己画值」这个前提。**

### 2.2 滚动截断为什么是正常现象

`BottomSheet` 的结构是：`header` / `body` / `footer` 三行 flex column，Header 与 Footer `flex: none`，Body `flex: 1 1 auto; min-height: 0; overflow-y: auto`。Footer 是 Body 的兄弟节点而非覆盖层；Body 自身有 `padding-bottom: 20px`，Footer 顶部的 12px 渐隐条 `pointer-events: none`。

因此初始位置看到日期卡下半部分进入 Footer 区域，是「内容继续向下、可滚动」的正常视觉提示，不是 Footer 压住内容。真正要验证的是滚动到底后的几何关系，本轮已补齐（见 §5.2）。

## 3. 修复方案

### 3.1 日期：可见值用普通 DOM 文本，原生 input 只做 picker 触发器

- 新增 `dateLabel` computed：把 `YYYY-MM-DD` 格式化为 `YYYY年M月D日`（如 `2026年12月14日`）；
- 新增 `.cl-field-value` 普通 `span` 负责显示，`aria-hidden="true"`，完全由 flex 垂直居中、左对齐；
- 真正的 `<input type="date">` 保留全部原生能力（系统 picker、`max`、`disabled`、`@input`），但改成 `.cl-field-input--date`：`position: absolute; inset: 0; opacity: 0`，透明铺满值区域，点击/触摸仍会命中它并唤起系统 picker；
- `aria-label="日期"` 留在原生 input 上，读屏仍读到真实日期控件与值；
- 日期与备注都包进同一个 `.cl-field-control`（`position: relative; display: flex; align-items: center; height: 50px`），两行的控件区从同一起点计算，左右边界天然一致。

这样做的取舍：可见文本与原生值可能出现「显示格式」差异（中文长日期 vs 系统本地化），但值同步由 `:value="date"` 保证；这是用「一层显示 + 一层交互」换取 iOS/Android/桌面完全一致的排版。

### 3.2 Body / Footer：不改结构，只补验证

本轮没有改 `BottomSheet.vue`、`RecordSheet.vue` 或 `.cl-sheet-*` 布局。原因：代码审计确认 Footer 不覆盖 Body，初始截断是滚动位置问题；在没有真机证据表明结构错误前改架构，会破坏 1.4.4a/b 已验证的 Top Layer、命中区与 safe-area 几何。

## 4. 代码改动明细

### `src/components/RecordFormFields.vue`

| 位置 | 改动 |
|---|---|
| `dateLabel` computed（L35–40） | `YYYY-MM-DD` → `YYYY年M月D日`，空值回退 `选择日期` |
| 日期行模板（L109–123） | `label` 内改为「标签 + `.cl-field-control`（`.cl-field-value` + 透明 date input）」 |
| 备注行模板（L124–137） | 备注 input 包进同款 `.cl-field-control` |
| `.cl-field-control`（L385–392） | `position: relative; display: flex; flex: 1 1 auto; align-items: center; min-inline-size: 0; block-size: 50px` |
| `.cl-field-value`（L395–403） | `inline-size: 100%; overflow: hidden; color: var(--cl-text-1); font-size: var(--cl-fs-headline); line-height: var(--cl-lh-headline); text-overflow: ellipsis; white-space: nowrap` |
| `.cl-field-value--empty`（L405–407） | `color: var(--cl-text-4)` |
| `.cl-field-input--date`（L442–449） | `position: absolute; inset: 0; inline-size: 100%; block-size: 100%; opacity: 0; cursor: pointer` |

原有 `.cl-field-input` 的 50px 行高、透明底、无边框、`focus-visible` 外框全部保留；焦点态仍由 `.cl-field-row:focus-within` 提亮整行。

### 测试

- `tests/unit/record-modal.test.ts`：
  - 输入计数正则从 `class="cl-field-input"` 放宽为 `class="cl-field-input(?:\s|")`，仍断言日期 + 备注共 **2 个输入**；
  - 新增契约「日期显示值走普通 DOM，原生 date 仅作透明 picker 触发器（1.4.4d iOS 对齐修复）」：断言 `.cl-field-value`、`.cl-field-input--date`、`.cl-field-control` 的 50px 高/居中，以及透明绝对定位；
- `tests/unit/record-sheet.test.ts`：
  - 新建态断言 `.cl-field-value` 文本等于 `YYYY年M月D日`；
  - 修改日期为 `2026-12-02` 后，断言可见值同步为 `2026年12月2日`。
## 5. 几何验证（Headless Chromium，390×844，模拟 safe-top 47 / safe-bottom 34）

### 5.1 日期对齐

| 指标 | 实测 |
|---|---|
| 可见值与「日期」标签垂直中心 | **均为 y=473**（差 0px） |
| 日期可见值 x 范围 | 92–342（宽 250） |
| 备注输入 x 范围 | 92–342（宽 250） |
| 日期可见值字号 / 行高 | 17px / 22px |
| 原生 date 盒 | x=92–342，y=448–498，**250×50**，`position: absolute`，`opacity: 0` |
| 日期行中心 `elementFromPoint` | 命中透明 date 输入（250×50，高 ≥ 44） |
| 可见值与原生值同步 | `2026-12-14` → `2026年12月14日` |

### 5.2 Body 滚动与 Footer

编辑态 Body 内容仅比视口多 64px，滚到底实测：

| 指标 | 实测 |
|---|---|
| `scrollTop` / 最大可滚动量 | **64 / 64**（恰好到底，无回弹差） |
| 日期/备注卡 | y=384–485 |
| Footer 顶边 / Body 底边 | **505 / 505**（紧接，不重叠） |
| 最后一行（备注行） | y=434–485，高 51；距 Body 底 20px（即 Body 的 `padding-bottom`） |
| 滚动后 Header 位置 | y=55，与滚动前完全一致 |

结论：`scrollTop = 0` 时看到日期卡下半部分，是内容延伸 + Footer 渐隐的正常提示；滚到底后整张卡完整停在 Footer 上方，Footer 不遮挡任何内容。

## 6. Before / After 对比截图

Before = 1.4.4c 第二轮（`p144c2-*`），After = 本轮（`p144d-*`）。均为 Chromium 390×844 同视口、同状态；**Before 的日期错位来自 iOS 真机，Chromium 的 Before 不能复现该 UA 行为，因此日期行的真机 Before 以上述两张 iPhone 截图为准。**

| 状态 | Before | After |
|---|---|---|
| 浅色新建 | `p144c2-after-light-390.png` | `p144d-after-light-390.png` |
| 浅色滚动后 | `p144c2-after-light-390-scrolled.png` | `p144d-after-light-390-scrolled.png` |
| 深色新建 | `p144c2-after-dark-390.png` | `p144d-after-dark-390.png` |
| 编辑态 | `p144c2-after-edit-390.png` | `p144d-after-edit-390.png` |
| 删除确认 | `p144c2-after-delete-390.png` | `p144d-after-delete-390.png` |
| 键盘弹出 | `p144c2-after-keyboard-390.png` | `p144d-after-keyboard-390.png` |
| 放弃确认条 | `p144c2-after-discard-390.png` | `p144d-after-discard-390.png` |
| 375×667 | `p144c2-after-small-375.png` | `p144d-after-small-375.png` |
| 393×852 | `p144c2-after-vp-393.png` | `p144d-after-vp-393.png` |
| 430×932 | `p144c2-after-vp-430.png` | `p144d-after-vp-430.png` |
| 320×568（压力） | `p144c2-after-vp-320.png` | `p144d-after-vp-320.png` |
| 1280×900 桌面 | `p144c2-after-desktop.png` | `p144d-after-desktop.png` |

全部位于 `design/phase-1.4/screens/`。After 截图可见：日期值 `2026年12月14日` 与备注占位同基线、同左边界；滚动后卡片完整位于键区上方；其余区域与 1.4.4c 第二轮一致（本轮未改视觉）。

## 7. 自动化测试

- `npm test`：18 文件 / **176 例通过**（上一轮 175 + 1 条 1.4.4d 契约）；
- `npx vue-tsc -b`：0 错误；
- `npm run build`：通过；
  - CSS 50.92 kB（gzip 9.65，较 1.4.4c 第二轮 +0.54 / +0.06）；
  - JS 251.77 kB（gzip 90.26，+0.36 / +0.13）；
  - precache 11 项 / 341.84 KiB（+0.88 KiB）；
- `grep -ril 'p144b' src public dist index.html`：空（生产包无诊断探针）；
- `git diff --check`：无空白错误。

## 8. Headless 实测（78/78）

脚本 `/tmp/verify-p144d.mjs`（仅临时目录，不进入仓库），在 1.4.4c 的 67 项基础上新增 11 项：

- 日期：可见值为 `YYYY年M月D日`、值与原生 input 同步、与标签垂直中心差 ≤1px、与备注输入左右边界一致、原生 input `absolute + opacity 0`、字号 17px、中心命中透明 input；
- 滚动：Body 可独立滚动且滚到底恰好到底、日期/备注卡整体在 Footer 上方、最后一行完整且距 Body 底 ≥8px、Footer 紧接 Body、滚动后 Header 位置不变。

原有覆盖继续全过：`:modal` / Teleport、Header/Footer 发丝线与托盘色、25 个控件中心命中、触控面积 ≥44、金额 52px 与长金额降档、分类切换、保存/编辑/删除确认/取消删除、未保存放弃条、键盘模拟、5 视口、深色、0 运行时错误。

## 9. 真机验收状态（未执行，不能宣称通过）

当前环境没有 iOS WebKit；safe-area（47/34）、键盘、视口均为 Chromium 模拟。以下必须在 iPhone 真机复核：

### Safari / PWA 待验

1. **日期行**：打开记账 Modal，确认日期值 `YYYY年M月D日` 与「日期」标签垂直居中、左对齐，与备注行同基线；
2. **点击日期**：点日期区域能唤起 iOS 系统日期滚轮；选完后可见值同步更新；`max=今天` 仍生效，不能选未来；
3. **备注行**：点备注能聚焦并弹出键盘，输入/收起正常；日期与备注行左右边界一致；
4. **滚动**：Body 可独立滑动；滚到底时日期/备注卡完整停在 Footer 上方，最后一行不被键盘托盘遮住；Header/Footer 不随手势移动；
5. **键盘**：备注聚焦时 Sheet 底部贴键盘上沿，保存按钮仍可见；收起后恢复；
6. **保存/编辑**：新建保存、编辑回填（日期显示中文长日期）、删除确认、取消删除、未保存放弃条；
7. **明暗**：浅色/深色下日期值、标签、透明 date 的焦点态（整行提亮）是否正常；
8. **命中区**：日期整行（250×50）与备注行均应易点，不出现只点到文字才响应的情况；
9. **读屏**：VoiceOver 读日期时仍播报「日期」+ 当前值，不重复朗读可见文本。

### PWA Standalone 额外待验

1. 从主屏幕图标启动，重复上面 1–9；
2. `navigator.standalone=true` 下 safe-area 顶/底与 Modal 几何；
3. visualViewport 键盘收缩时 `--cl-sheet-kb` 表现；
4. 先排除旧缓存：确认 Safari 与 Standalone 加载同一份 JS/CSS hash；
5. 系统返回手势 / 未保存保护 / Body 滚动锁。
## 10. 是否影响既有功能

- 业务与数据层：**未改**（金额整数分、日期本地字符串、IndexedDB 仓储、备份格式、统计逻辑均未触碰）；
- 交互：日期仍由真实原生 input 驱动，`@input` 事件、`max`、`disabled` 行为不变；备注 input 只是多包一层 `.cl-field-control`，事件绑定不变；
- 视觉：除日期行显示方式与对齐外，未改 1.4.4c 的 Hero、分类、键区、Header/Footer、删除确认、放弃条；
- 无障碍：可见值 `aria-hidden`，真实 input 保留 `aria-label="日期"`，不产生重复朗读；
- 测试：无删除、无降低断言，仅新增 1 条契约并放宽输入计数正则；
- 构建：无新增依赖，无 PWA 配置改动，生产包无 P144B 探针。

## 11. 已知限制

- Chromium（Blink）≠ iOS WebKit；日期行修复的设计目标就是绕开 WebKit 内部绘制，但**仍需真机确认透明 date 在 iOS 上可点击并唤起 picker**；
- safe-area、键盘为模拟值，只证明给定几何下样式成立；
- iOS 原生 date picker 的弹出样式、语言、滚轮行为由系统决定，页面无法定制；
- 中文长日期在极端窄视口（320px）下由 `text-overflow: ellipsis` 兜底，正常日期完整显示；
- 透明 input 覆盖整行，若未来在日期行右侧加图标/按钮，需要重新划分命中层。

## 12. 后续建议

1. 先按 §9 在 iPhone Safari 与 PWA Standalone 完成真机验收，重点确认「点日期弹 picker」与「滚到底不遮挡」；
2. 真机通过后，如需提交/推送/部署，请分别明确授权（G1：提交、推送、发布各自独立）；
3. 若真机上日期值仍出现基线偏差，优先检查 iOS 版本与 `font-size/line-height` 对 `.cl-field-value` 的影响，而不是回退到原生 date 直接显示；
4. 后续可考虑把「中文长日期」格式抽到 `src/domain/date.ts` 并补单测（本轮为最小改动，格式留在展示组件内）。

## 13. 状态标记

| 分类 | 状态 |
|---|---|
| 日期对齐修复 | ✅ 已实施（`RecordFormFields.vue`） |
| Body 滚动几何 | ✅ 已用 Headless 断言验证（未改结构） |
| 自动化测试 | ✅ 18 文件 / 176 例，tsc 0，build 通过 |
| Headless Chromium | ✅ 78/78 + 12 张 after 截图（不代表真机） |
| Safari 真机 | ❌ 未执行 |
| PWA Standalone 真机 | ❌ 未执行 |
| 提交 / 推送 / 发布 | ❌ 未做 |

## 14. Git 与复现

- 分支 `main`，HEAD `5bef907`，领先 `origin/main` 1 个提交；
- 本轮改动（均未提交）：
  - `src/components/RecordFormFields.vue`（该目录整体仍未跟踪，属 1.4.4 系列工作区）；
  - `tests/unit/record-modal.test.ts`、`tests/unit/record-sheet.test.ts`；
  - 新增 `design/phase-1.4/12-phase-1.4.4d-report.md` 与 `design/phase-1.4/screens/p144d-after-*.png`；
- 未改 `src/domain`、`src/repositories`、`src/services`、路由、PWA 配置与依赖；
- 复现：

```bash
npm test
npx vue-tsc -b
npm run build
# preview 4173 + Chrome CDP 9333 后：
node /tmp/verify-p144d.mjs
```
