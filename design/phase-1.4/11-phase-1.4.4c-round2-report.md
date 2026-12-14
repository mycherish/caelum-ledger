# Phase 1.4.4c 第二轮报告 — Record Modal 视觉重新设计

> 目标：不是再调 padding / margin / 圆角 / 颜色，而是重新建立记账 Modal 的视觉层次，同时保留 1.4.4a/b 的 Teleport、Top Layer、命中修复与全部业务能力。
> 结果：已完成视觉重构（金额 Hero、分类图标卡、inset 表单卡、键盘托盘、确认态重做、桌面操作区收窄）；自动化 + Headless Chromium 全部通过；**iOS Safari 与 PWA Standalone 真机仍未验证**。

## 0. 本轮结果摘要

| 项目 | 结果 |
|---|---|
| 设计概念 | 「纸面 Modal」：header / footer 为 `--cl-bg` 托盘，body 为 `--cl-bg-elevated` 纸面；内容区以金额 Hero 为视觉中心，分类与表单各自成块 |
| 修改文件 | 6 个：`BottomSheet.vue`、`RecordFormFields.vue`、`NumberPad.vue`、`RecordSheet.vue`、`tokens.css`、`tests/unit/record-modal.test.ts` |
| 业务/数据/路由 | 未改（无 Schema、金额精度、账单结构、备份、路由、未保存保护改动） |
| 自动化测试 | 18 文件 / **175 例全绿**（+1 条 1.4.4c 视觉契约） |
| vue-tsc | 0 错误 |
| 构建 | 通过：CSS 50.38 kB（gzip 9.59）、JS 251.41 kB（gzip 90.13）、precache 11 项 / 340.96 KiB |
| Headless Chromium | **67/67 断言通过**，0 运行时错误，覆盖明暗、键盘模拟、长金额、5 视口与全交互 |
| 截图 | 12 组 before/after 同视口同状态（见 §2） |
| Safari 真机 | ❌ 未执行 |
| PWA Standalone 真机 | ❌ 未执行 |
| 提交 / 推送 / 部署 | 未提交、未推送、未部署 |

## 1. 设计判断：为什么这样改

旧版的问题不是「不好看」，而是**没有层次**：Header、金额、分类、日期备注、键区、保存条全部是同一张白纸上的灰块；分类选中只是 1px 绿描边；日期/备注仍是两个独立描边输入框——整体仍像网页表单。

本轮只做三件结构性的事：

1. **把 Modal 分成三层**：顶部 Header、底部键盘托盘使用 `--cl-bg`，中间内容区使用 `--cl-bg-elevated`，用发丝线 + 底色差建立前后景；
2. **金额成为独立 Hero**：`--cl-accent-soft` 浅绿纸卡 + 描边，收支切换与 52px 金额一起构成视觉中心；
3. **把「控件堆叠」改成「组件块」**：分类改成图标胶囊卡（选中实底），日期/备注合并成一张 inset 列表卡，数字键改成浅色纸面键帽。

Modal 外框尺寸（safe-area ± 8、左右 12、30 圆角、桌面 680）**刻意保留**：这是 1.4.4a / 1.4.4b 已用真机反馈和命中测试验证过的几何，本轮没有为了让截图「看起来变了」去改它。

## 2. Before / After 对比截图（同视口、同状态）

Before = 1.4.4c 第一轮完成后的状态；After = 本轮重新设计。均在 Chromium 390×844（模拟 safe-top 47 / safe-bottom 34），键盘为 DOM 模拟。

| 状态 | Before | After |
|---|---|---|
| 浅色新建 | `p144c-after-light-390.png` | `p144c2-after-light-390.png` |
| 深色新建 | `p144c-after-dark-390.png` | `p144c2-after-dark-390.png` |
| 编辑态 | `p144c-after-edit-390.png` | `p144c2-after-edit-390.png` |
| 删除确认 | `p144c-after-delete-390.png` | `p144c2-after-delete-390.png` |
| 键盘弹出 | `p144c-after-keyboard-390.png` | `p144c2-after-keyboard-390.png` |
| 放弃确认条 | `p144c-after-discard-390.png` | `p144c2-after-discard-390.png` |
| 375×667 | `p144c-after-small-375.png` | `p144c2-after-small-375.png` |
| 393×852 | `p144c-after-vp-393.png` | `p144c2-after-vp-393.png` |
| 430×932 | `p144c-after-vp-430.png` | `p144c2-after-vp-430.png` |
| 320×568（压力） | `p144c-after-vp-320.png` | `p144c2-after-vp-320.png` |
| 1280×900 桌面 | `p144c-after-desktop.png` | `p144c2-after-desktop.png` |
| Body 滚动后 | `p144c-after-light-390-scrolled.png` | `p144c2-after-light-390-scrolled.png` |

全部位于 `design/phase-1.4/screens/`。

## 3. 逐区域改动（尺寸 / 色彩 / 层次）

### 3.1 Modal 与整体层次

| 项 | Before | After |
|---|---|---|
| Header / Footer 背景 | 与 body 同为 elevated | `--cl-bg` 托盘（浅色 #F6F6F3 / 深色 #151714），发丝线收口 |
| Body 背景 | elevated | `--cl-bg-elevated`（浅色 #FBFAF7 / 深色 #191C18） |
| 结构 | 白色容器内堆控件 | 顶栏 / 纸面内容 / 键盘托盘三段式 |
| 外框几何 | safe+8、左右 12、30 圆角、桌面 680 | 不变（已验证的命中/安全区几何） |

### 3.2 Header

- 取消 / 标题 / 删除统一为 17pt 字阶（取消、删除 17/22 medium，标题 17/22 semibold）；三列 grid 保持 1fr auto 1fr，标题严格居中；命中区仍 44×44。
- 编辑态「删除」仍在右侧，文字贴右，与左侧「取消」形成 20/20 的对称内缩。

### 3.3 金额 Hero（新结构）

| 项 | Before | After |
|---|---|---|
| 容器 | 无，金额裸放在白底 | 326×162 的 `--cl-accent-soft` 纸卡，22px 圆角 + `--cl-accent-soft-border` 描边 |
| 收支切换 | 52 高灰底，选中白块 | 50 高白轨 + 3px 内衬，选中为 `--cl-accent-fill` 实底胶囊，文字 `--cl-on-accent` |
| 金额字号 | 44px / 700 | **52px / 600**（长金额 ≥10 字符自动降到 38px，避免撑破） |
| 货币符号 | 22px | 26px（compact 时 17px） |
| 空金额 | 与真实金额同色 | `--cl-text-4` 退后一层，`¥0` 不再像已输入 |
| 标签 | 「金额（元）」13px 左对齐 | 「金额」12px 居中、0.08em 字距 |

### 3.4 分类

| 项 | Before | After |
|---|---|---|
| 视觉 | 4×2 灰底卡片 | 4×2 透明卡 + 28px 圆形图标胶囊 + 12px 名称 |
| 未选中 | `--cl-fill-1` 灰底 | 透明底、无边框、图标胶囊 `--cl-fill-1`、文字 `--cl-text-2` |
| 选中 | accent-soft 浅底 + 1px 绿描边 | `--cl-accent-fill` 实底 + `--cl-on-accent` 文字 + `--cl-accent-soft-border` 外环 + 深色图标胶囊 |
| 尺寸 | 75.5×60 | 75.5×60（触控不缩） |
| 分级 | 仅颜色变化 | 背景、文字、边界三种差异同时存在 |

### 3.5 日期 / 备注

| 项 | Before | After |
|---|---|---|
| 结构 | 两个独立 label + 两个描边输入框（各 44 高，共 144） | **一张 326×101 inset 卡**：两行 50/51（含发丝分隔），标签列固定 32px |
| 输入 | 白底 + `--cl-line-strong` 描边 + 12 圆角 | 透明输入，无内边框；整行 50 高即热区 |
| 边界 | 靠 `inline-size:100%` 保证一致 | 同一张卡内两行，输入左右边界实测均为 x=92–342 |
| 聚焦 | 输入框描边 | 整行提亮到 `--cl-surface`，标签变 accent |

### 3.6 数字键盘与保存区

| 项 | Before | After |
|---|---|---|
| 键帽 | `--cl-fill-1` 灰底、12 圆角 | `--cl-surface` 纸面 + 1px `--cl-line` 描边、16 圆角、22px/500 字 |
| 托盘 | 与 body 同底 | `--cl-bg` 键盘托盘 + 发丝线，footer 上方 12px 内容渐隐 |
| 键高 | 48 | 48（触控不缩） |
| 保存 | 52 高、17pt、16 圆角 | 52 高、17pt、16 圆角；禁用灰面灰字；位置 y=738–790 |
| 键盘态（模拟） | 键区隐藏、保存可见 | 相同；Sheet 底边 466，保存 402–454 |
| 桌面 | 键区 / 保存铺满 640 | 键区与保存收窄到 **440px 居中** |

### 3.7 删除确认态 / 放弃条

- 删除确认新增 48px `--cl-danger-soft` 圆形垃圾桶图标；标题 20pt；摘要改为 inset 三行列表（48 高/行 + 0.5px 分隔）；警告居中 danger 色。
- 取消仍为 ghost、确认删除仍为 `--cl-danger` 实底，层级不变；仍是同一 Modal 内 mode 切换，不新建弹层。
- 放弃条背景由 `--cl-fill-1` 改为 `--cl-warn-soft`，危险动作仍用 `--cl-danger` 文字。

## 4. 尺寸与间距变化（390×844 实测）

| 元素 | Before | After |
|---|---|---|
| Body 内容高度 | 504 | **469（−35）** |
| 430×932 首屏 | 需滚动 11px | **完整显示，无滚动** |
| 金额 | 44px / 700 | 52px / 600（compact 38px） |
| 分类卡 | 75.5×60 | 75.5×60（视觉重做，尺寸不变） |
| 日期/备注总高 | 144 | 101（−43） |
| 键帽 | 48 高 / 12 圆角 / 灰底 | 48 高 / 16 圆角 / 白底描边 |
| 保存 | 52 高 / 17pt | 52 高 / 17pt |
| 键区 / 保存桌面宽 | 640 | 440 |

## 5. 浅色 / 深色 token 对应

| 区域 | 浅色 | 深色 |
|---|---|---|
| Header / Footer 托盘 | `--cl-bg` #F6F6F3 | `--cl-bg` #151714 |
| Body 纸面 | `--cl-bg-elevated` #FBFAF7 | #191C18 |
| 金额 Hero | `--cl-accent-soft` #F2F5EF + border #CBD8C2 | #1F2A21 + #2F4032 |
| 分类选中 | `--cl-accent-fill` #526B54 / 文字 #F6F6F3 | #567055 / #F4F8F1 |
| 分类未选中 | 透明 + `--cl-fill-1` 图标 | 透明 + #262A24 |
| 表单卡 | `--cl-fill-1` #F1F0EA | #262A24 |
| 键帽 | `--cl-surface` #FFFFFF + `--cl-line` | #1E211D + 半透明白 |
| 保存禁用 | `--cl-fill-1` + `--cl-text-4` | #262A24 + #8F9587 |
| 删除确认 | `--cl-danger-soft` #F7EBE7 / danger #9A4F43 | #392B28 / #D99182 |
| 放弃条 | `--cl-warn-soft` #F6EFE0 | #332C1E |

## 6. 交互与命中回归

Headless Chromium 共 **67 项断言全部通过**（脚本 `/tmp/verify-p144c2.mjs`，不进入仓库）：

- 结构：`:modal`、Teleport 到 body、header/footer 发丝线与托盘底色、body 内部滚动；
- 命中：25 个可见控件中心 `elementFromPoint` 命中自身；除标题外全部触控面积 ≥44×44；分类 60 高、segment 44 高、键帽 48 高；
- 金额：52px 字阶、空态灰字、9 位整数 + 2 位小数自动 38px 且不省略、退格清空回空态；
- 分类：收入/支出切换、逐个点击、选中态背景/文字/边界、未选中透明；
- 表单：日期/备注在同一卡内左右边界完全一致（x=92–342）、备注滚动后可见且中心可命中；
- 键盘：键区隐藏、保存按钮仍在 Sheet 内（402–454 < 466）；
- 保存/编辑/删除：保存 12.34 后账本 1 条；编辑回填；删除确认图标/摘要行；取消删除回编辑；确认删除后记录消失；
- 未保存保护：改备注 → 取消 → 放弃条（warn 底）→ 继续编辑 → 再取消 → 放弃，不落库；
- 5 视口：375/390/393/430/1280 无横向溢出、Sheet 在视口内、保存完整可见、滚动后 header/footer 不动、移动端 12px 边距、桌面 680 居中且操作区 440；
- 深色：Hero / 选中分类 / footer 托盘同步变暗，禁用保存灰面灰字；
- 全流程 0 运行时错误。

## 7. 自动化与构建

- `npm test`：18 文件 / **175 例通过**（新增 1 条视觉契约；原有业务/数据/交互断言未降低）；
- `npx vue-tsc -b`：0 错误；
- `npm run build`：通过；CSS 50.38 kB（gzip 9.59，较上一轮 +3.07/+0.48）、JS 251.41 kB（gzip 90.13，+0.68/+0.15）、precache 11 项 / 340.96 KiB；
- 生产包无 P144B 痕迹：`grep -ril 'p144b' src public dist index.html` 为空。

## 8. 真机验收状态（未执行，不能宣称通过）

当前环境没有 iOS WebKit：所有 safe-area（47/34）、键盘、视口数字均为 Chromium 模拟。

### Safari 真机待验

1. 打开/关闭 Modal；标题居中、取消/删除左右对称、按钮完整可见；
2. 顶部不侵入灵动岛/状态栏；系统临时通知覆盖时不出现永久留白；
3. 底部保存按钮不被 Home Indicator 遮挡；
4. 金额 Hero 的 52px 数字、空态灰 0、长金额降档是否自然；
5. 分类 8 个逐项点击：选中实底、未选中透明、图标胶囊是否对齐；
6. 日期原生 picker 在两行 inset 卡里的显示与对齐；备注聚焦、键盘弹出/收起；
7. 保存、取消、删除确认、取消删除、未保存放弃条；
8. Body 内部滚动、Header/Footer 固定；分类多时滚到底；
9. 浅色 / 深色；
10. 命中区仍 ≥44pt（重点：分类、键帽、日期/备注行、保存）。

### PWA Standalone 待验

1. 添加到主屏幕后从图标启动，重复上面 1–10；
2. `navigator.standalone=true` 下的 safe-area 顶/底与 Modal 几何；
3. visualViewport 键盘收缩时 `--cl-sheet-kb` 的表现；
4. Safari 与 Standalone 的 JS/CSS hash 是否一致（先排除旧缓存）；
5. 系统返回手势/未保存保护/滚动锁；
6. 正式包无 P144B 徽标。

## 9. 已知限制

- Chromium（Blink）≠  iOS WebKit；发丝线、原生 date picker、键盘行为需真机复核；
- 键盘与 safe-area 是模拟；只证明样式在给定几何下成立；
- 375/320 仍需 Body 滚动（固定 Header/Footer + 固定键区是既有架构），本轮用发丝线 + 12px 渐隐提示，不改结构；
- 删除确认仍是同一近全屏 Modal 的 mode 切换，不是紧凑 Alert（任务要求保留架构）；
- 桌面端 440px 操作区是视觉收窄，不影响触控面积；
- 无新增依赖、无 `backdrop-filter`、无 `z-index`、无 transform 动画。

## 10. 状态标记

| 分类 | 状态 |
|---|---|
| 视觉方案与实施 | ✅ 6 文件（未提交） |
| 自动化测试 | ✅ 18 文件 / 175 例，tsc 0，build 通过 |
| Headless Chromium | ✅ 67/67 + 12 组对比截图（不代表真机） |
| Safari 真机 | ❌ 未执行 |
| PWA Standalone 真机 | ❌ 未执行 |
| 提交 / 推送 / 发布 | ❌ 未做 |

## 11. Git 与下一步

- 修改：`src/styles/tokens.css`、`src/components/BottomSheet.vue`、`src/components/RecordFormFields.vue`、`src/components/NumberPad.vue`、`src/components/RecordSheet.vue`、`tests/unit/record-modal.test.ts`；新增本报告与 `p144c2-*` 截图；
- 未改 `src/domain`、`src/repositories`、`src/services`、路由、备份格式、PWA 配置与依赖；
- 分支 `main`，HEAD `5bef907`，领先 `origin/main` 1 个提交；未提交、未推送、未发布；
- 下一步：真机按 §8 验收；通过后如需提交/推送/部署，请分别授权（G1）。

### 附：复现命令

```bash
npm test
npx vue-tsc -b
npm run build
# Headless 验证（脚本仅在 /tmp，不进入仓库）：preview 4173 + Chrome CDP 9333 后执行
node /tmp/verify-p144c2.mjs
```
