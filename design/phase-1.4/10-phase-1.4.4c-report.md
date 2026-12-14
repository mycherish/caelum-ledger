# Phase 1.4.4c 报告 — iOS PWA Modal 视觉精修

> 目标：在保留 1.4.4a Teleport / Top Layer / 点击修复、1.4.4b 诊断结论的前提下，把记账 Modal 精修成成熟的 iOS 原生风格界面。
> 约束：本轮只动视觉层（CSS/模板 class 与 3 条契约测试），不改 IndexedDB Schema、金额精度、账单结构、备份 JSON、路由语义、业务逻辑、未保存保护；不引入依赖、不加 z-index、不滥用模糊。
> 结论：视觉修改已完成并通过自动化 + Headless Chromium 回归；**iOS Safari 与 PWA Standalone 真机验收尚未执行**，不能宣称真机通过。

## 0. 交付摘要

| 项目 | 结果 |
|---|---|
| 修改文件 | 4 个：`src/components/BottomSheet.vue`、`src/components/RecordSheet.vue`、`src/styles/components.css`、`tests/unit/record-modal.test.ts` |
| 自动化测试 | 18 文件 / **174 例全绿**（较上轮 +3 条视觉契约测试） |
| vue-tsc | 0 错误 |
| npm run build | 通过；CSS 47.31 kB（gzip 9.11，+0.56/+0.11），JS 250.73 kB（gzip 89.98，不变），precache 11 项 / 337.29 KiB |
| Headless Chromium | **52/52 断言通过**，覆盖 5 视口、明暗、键盘模拟、保存/取消/删除/分类逐项点击；0 运行时错误 |
| 截图 | 17 张对比图（before 5 + after 12），见 `design/phase-1.4/screens/p144c-*` |
| Safari 真机 | ❌ 未执行（当前环境无法运行 iOS WebKit） |
| PWA Standalone 真机 | ❌ 未执行（同上） |
| 提交 / 推送 / 发布 | 未提交、未推送、未发布（本轮按要求暂停） |

## 1. 审计：定位到的 6 个具体视觉问题

审计方法：先读 BottomSheet / RecordSheet / RecordFormFields / NumberPad 的结构与 CSS，再用 Chromium 在 390×844（模拟 safe-top 47 / safe-bottom 34）采集 before 截图与逐控件几何，逐条对照任务书五项。

| # | 问题（Before 证据） | 修改 | 结果 |
|---|---|---|---|
| 1 | Header / Body / Footer 没有视觉边界：header、footer 背景透明，滚动内容与键区直接贴在一起（`p144c-before-light-390.png`） | header 加 `border-block-end`、footer 加 `border-block-start`，统一 0.5px `--cl-line` 发丝线 | 三段层次清晰，且不增加阴影/模糊层 |
| 2 | 禁用态保存按钮是「半透明品牌绿 + 白字」：浅色下发白、深色下发灰，文字几乎读不出（before 截图） | 主按钮禁用改为 `--cl-fill-1` 底 + `--cl-text-4` 字、`opacity: 1`（仅主按钮） | 明确“不可点”，文字仍可读；启用态品牌绿不变 |
| 3 | 取消 / 删除文字不对称：取消文字内缩 20px，删除文字内缩 **27px**（44px 命中区里居中导致） | 删除按钮 `justify-content: flex-end` | 实测 20px / 20px，左右对称 |
| 4 | 滚动截断生硬：390 首屏在日期框下沿硬切；375/320 直接切在分类卡片或金额中间，像布局坏掉 | footer 上方加 20px「内容渐隐到底色」渐变（`::before` + `pointer-events: none`） | 截断变为“还有内容”的滚动暗示；不影响命中 |
| 5 | 主 CTA 字号 15pt 偏小，和近全屏 Modal 的面积不匹配 | `.cl-save-button` 改 17pt / 22 行高 | 与 iOS 大面积 CTA 排版一致 |
| 6 | 删除确认态与编辑态视觉语言不统一：标题/操作按钮已有，但内容与 footer 之间缺分隔 | 不新建弹层、不改 mode 切换；仅由 header/footer 发丝线统一语言；**放弃垂直居中方案**（会让切换时内容跳位） | 确认态从 header 下方开始，与编辑态连续，按钮层级（幽灵取消 / 实心危险）保持 |

### 未改动的部分（按任务书保护）

- 不改 `dialog.showModal()`、Teleport 到 body、top-layer、滚动锁、焦点恢复、`aria-modal`；
- 不改 Modal 几何：top = safe-top + 8、bottom = safe-bottom + 8、左右 12、圆角 30、桌面最大宽 680 / 高 880；
- 不改 Keypad 48px 键高、Header 44px、日期/备注 44px 高、分类 60px 高；
- 不改保存/删除/未保存保护/深链/路由行为；
- 不加 `backdrop-filter`、不加 `transform` 动画、不加新依赖。

## 2. 视觉规格落地（390×844，模拟 safe-top 47 / safe-bottom 34）

| 元素 | 修改后实测 |
|---|---|
| Modal | (12, 55)，366×747；顶部距状态栏安全区 8px，底部距 Home Indicator 安全区 8px |
| Header | 高 45（44 设计高度 + 0.5px 发丝线）；标题 17pt 居中，文字中心 y=77 |
| Body | 405 高（scrollHeight 504）；内边距 8/20/20；可独立滚动 |
| Footer | 297 高；keypad 4 行 × 48px、间距 8；保存条 52 高、y=738–790 |
| 分类卡 | 75.5×60，圆角 12，4 列 8px 间距；选中 1px 品牌绿描边 + accent-soft 底 |
| 日期 / 备注 | 均 311×44，左右边界完全一致（x=32–343） |
| 取消 / 删除 | 命中区均 44×44；文字左右内缩均 20px |
| 键盘态（模拟） | Sheet 底边 466、保存按钮 402–454（完整可见），键区隐藏 |

多视口（同一构建、模拟安全区）：

| 视口 | Sheet | Body 高 / 内容高 | 横向溢出 | 保存按钮 |
|---|---|---|---|---|
| 375×667 | 351×570 | 228 / 504 | 无 | 561–613，完整 |
| 390×844 | 366×747 | 405 / 504 | 无 | 738–790，完整 |
| 393×852 | 369×755 | 413 / 504 | 无 | 746–798，完整 |
| 430×932 | 406×835 | 493 / 504 | 无 | 826–878，完整 |
| 320×568（压力测试） | 296×471 | 129 / 504 | 无 | 462–514，完整 |
| 1280×900（桌面） | 680×820，居中 (300,40) | 478 / 504 | 无 | 796–848，完整 |

说明：320 视觉压力测试仍模拟了 47px 顶部安全区（真实 320pt 宽设备通常是 SE，安全区不同），只用于验证“不横向溢出、保存可见、可滚动”。小屏出现 Body 内部滚动是既有架构（header/footer 固定），本轮用发丝线 + 渐隐让它可读，不牺牲命中区。

## 3. 验证：自动化与 Headless（可复现）

### 3.1 自动化门槛

- `npm test`：18 文件 / 174 例通过；新增 3 条契约：header/footer 发丝线 + body flex；取消/删除对称 + 保存 17pt；禁用主按钮灰面灰字。
- `npx vue-tsc -b`：0 错误。
- `npm run build`：通过；产物见 §0；`grep -ril 'p144b' src public dist index.html` 为空。

### 3.2 Headless Chromium 52 项断言（脚本 `/tmp/verify-p144c.mjs`，非生产代码）

覆盖分组：

1. 结构：dialog open、`:modal`=true、仍 Teleport 到 body、header/footer 发丝线存在、390 无横向溢出、body 可滚动；
2. 命中：25 个可见控件（12 键盘键 + 8 分类 + 2 收支 + 取消/保存/标题）中心 `elementFromPoint` 均命中自身；除标题外全部触控控件 ≥44×44；
3. 交互：收入/支出切换分类、逐个分类点击、数字键盘输入 12.34、保存后账本出现 1 条、编辑回填、删除确认、取消删除回编辑、未保存取消出放弃条、继续编辑、放弃不保存、确认删除后记录消失；
4. 键盘模拟：键区隐藏、保存按钮仍在 Sheet 内可见（bottom 454 < sheet bottom 466）；
5. 5 视口：无横向溢出、Sheet 在视口内、保存完整可见、滚动后 header/footer 位置不变、移动端左右 12px、桌面 680 宽且居中；
6. 深色：Sheet 表面 `rgb(25,28,24)`，禁用保存 `rgb(38,42,36)` 底 + `rgb(143,149,135)` 字（非半透明绿）；
7. 全流程 0 运行时错误。

### 3.3 截图对比（均在 Chromium 390×844 / DPR2；键盘为 DOM 模拟）

- 浅色新建：`p144c-before-light-390.png` → `p144c-after-light-390.png`
- 深色新建：`p144c-before-dark-390.png` → `p144c-after-dark-390.png`
- 编辑态：`p144c-after-edit-390.png`（before 对照见 before-light 的结构差异）
- 删除确认：`p144c-before-delete-390.png` → `p144c-after-delete-390.png`
- 键盘态：`p144c-before-keyboard-390.png` → `p144c-after-keyboard-390.png`
- 放弃确认条：`p144c-after-discard-390.png`
- 小屏 / 大屏 / 桌面：`p144c-after-small-375.png`、`p144c-after-vp-393.png`、`p144c-after-vp-430.png`、`p144c-after-vp-320.png`、`p144c-before-desktop.png` → `p144c-after-desktop.png`
- 滚动后：`p144c-after-light-390-scrolled.png`

## 4. 触摸命中区回归结论

样式调整只增加两条 0.5px 发丝线与 footer 渐隐层，未改变任何控件盒模型：

| 控件 | Before（390） | After（390） |
|---|---|---|
| 键盘首键 | 32,514 / 103.3×48 | 32,514 / 103.3×48 |
| 保存按钮 | y738–790 / 52 高 | y738–790 / 52 高 |
| 分类首卡 | 75.5×60 | 75.5×60 |
| 取消按钮 | 28,55 / 44×44 | 28,55 / 44×44 |
| Segment | 326×52 | 326×52 |

Body 高度 407 → 405（少 2px，正好是 header/footer 两条 0.5px 线），表单内容整体下移 1px；键区与保存条位置完全不变。footer 渐隐层 `pointer-events: none`，25 个控件中心命中仍全部通过。

## 5. 诊断代码清理复核（1.4.4b 遗留）

- 生产构建：`grep -ril 'p144b' src public dist index.html` → **无匹配**；`dist/index.html` 只有 `/caelum-ledger/assets/index-*.js`；
- `package.json` scripts 中无注入命令；`diagnostics/phase-1.4.4b/` 仅作为未跟踪的手动工具保留，不会进入 `npm run build`；
- 正式 UI 无任何 P144B 徽标（after 截图可证）；`dist/` 被 gitignore，重新 build 即纯净；
- 结论：诊断代码与正常构建隔离，满足“不得进入正式生产包”。

## 6. iOS Safari 真机验收 — ❌ 未执行

当前环境没有 iOS WebKit / iPhone，**没有采集 Safari 真机数据**；本文所有 safe-area、键盘、视口数字都是 Chromium 模拟值，不能当作真机结论。

待你在 iPhone Safari 验收（建议 iPhone 12 / 16 / SE / Plus 各一台）：

1. Modal 打开/关闭；标题居中、取消/删除文字左右对称、按钮完整可见；
2. 顶部不侵入状态栏/灵动岛；灵动岛临时通知覆盖时不出现“永久大留白”；
3. 底部保存按钮不被 Home Indicator 遮挡；
4. 日期与备注左右边界一致、标签间距一致；分类卡尺寸/圆角/选中态一致；
5. 分类逐个点击、键区逐个点击、保存、取消、删除、删除确认、取消删除；
6. 有草稿点取消 → 放弃条 → 继续编辑 / 放弃；
7. 键盘弹出：键区隐藏、保存按钮仍可见；收起后布局恢复；
8. Body 内部滚动、Header/Footer 保持固定；分类多时滚到底；
9. 浅色 / 深色；
10. 命中区仍为 ≥44pt（重点：键区、分类、取消/删除、保存）。

## 7. PWA Standalone 真机验收 — ❌ 未执行

同样未采集主屏幕模式数据。待验收：

1. 添加到主屏幕后从图标启动，重复 §6 的 1–10；
2. 顶部安全区（navigator.standalone=true 下 env(safe-area-inset-top)）与 Modal 顶边距；
3. 底部安全区与保存按钮位置；
4. 键盘弹出/收起时 visualViewport 收缩与 `--cl-sheet-kb` 表现；
5. 旧缓存排查：Safari 与 Standalone 的 JS/CSS hash 是否一致（若不一致，先清站点数据/删图标重建，避免旧版本干扰视觉判断）；
6. 系统返回手势/Esc 等价关闭路径、滚动锁、未保存保护；
7. 正式包无 P144B 徽标。

## 8. 已知限制与风险

- Chromium（Blink）≠ iOS WebKit：发丝线、圆角、`env()`、键盘行为都需真机复核；
- 键盘态、安全区均为模拟（通过 CSS 变量与 DOM class），只证明样式在给定几何下成立；
- 小屏（375/320）Body 需要滚动是既有架构选择（固定 Header/Footer + 固定键区），本轮不做结构重构；渐隐只是滚动提示；
- 删除确认仍是“同一近全屏 Modal 内的 mode 切换”，不是紧凑 Alert；这是任务书要求保留的架构；
- 禁用主按钮改为灰色是 Deliberate：保证可读性优先于品牌绿的一致性；
- 未在真机验证 Dynamic Island 临时系统通知覆盖；应用不做动态读取，也不为其增加永久留白。

## 9. 状态标记

| 分类 | 状态 |
|---|---|
| 已定位视觉问题 | ✅ 6 项（见 §1） |
| 已实施视觉修改 | ✅ 4 文件（未提交） |
| 自动化测试 | ✅ 18 文件 / 174 例，vue-tsc 0，build 通过 |
| Headless Chromium 验证 | ✅ 52/52 + 17 张截图（不代表真机） |
| Safari 真机验证 | ❌ 未执行 |
| PWA Standalone 真机验证 | ❌ 未执行 |
| 提交 / 推送 / 发布 | ❌ 未做（按要求暂停） |

## 10. Git 与下一步

- 本轮改动文件：`BottomSheet.vue`、`RecordSheet.vue`、`components.css`、`record-modal.test.ts`；新增报告与本轮截图；`diagnostics/` 仍为未跟踪工具；
- 未改 `src/domain`、`src/repositories`、`src/services`、路由、备份格式、`package.json` 依赖；
- 分支 `main`，HEAD `5bef907`，领先 `origin/main` 1 个提交；未提交、未推送、未发布；
- 下一步：请在 iPhone Safari / 主屏幕 PWA 做 §6/§7 真机验收；通过后如需提交/推送/部署，请分别授权（按 G1，提交 ≠ 推送 ≠ 发布）。

### 附：本轮可复现命令

```bash
npm test
npx vue-tsc -b
npm run build
# Headless 验证（脚本只在 /tmp，不进入仓库）：先启动 preview 4173 与 Chrome CDP 9333，再执行
node /tmp/verify-p144c.mjs
```
