# 05 · Phase 1.4.4 实施方案：记账 Sheet（新增 / 编辑同源）

> **状态**：🟡 方案已出，**未写一行实现代码**（本轮受「只做 5 项、禁止实施 1.4.4」约束）。**P1–P3 三项决策已于 2026-12-14 确认（§14）；D3 的删除确认形态按 §14.2 变更。**
> **对应编号**：你的 **1.4.4** = `08-handoff-plan.md` 的 **1.4.3b 记账 Sheet**（对照见 [00-decisions-and-mapping.md](00-decisions-and-mapping.md) §1）。
> **前置**：1.4.2 外壳 + 1.4.3 账本页 UI 已完成（未提交、真机待验收）；[04-iphone-acceptance.md](04-iphone-acceptance.md) 的 A 组要在本阶段后按新行为复验。
> **建立时间**：2026-12-13。
> **引用约定**：文中 `05 §11` / `06 §3` / `08 §2.3` 等，均指 `design/phase-1.3/` 下的同名设计文档（05-components / 06-pages / 08-handoff-plan），不是本目录的 05 号文件。

---

## 0. 一句话结论

把 `/record` 从「整页路由」改成「浮在账本之上的 BottomSheet」：**新增与编辑是同一个组件**（`?id=` 决定编辑态），删除从列表行迁到编辑态顶部并走**同一 Sheet 内的删除确认态**（§14 P3）；同时补齐 Sheet 的**退场动画、拖拽关闭、键盘联动、离开确认**。**不动** IndexedDB Schema、账单数据结构、备份 JSON、金额精度与 PWA 配置。

---

## 1. 范围

### 1.1 做（8 项）

| # | 交付 | 验收含义 |
|---|---|---|
| **F-1** | 记账改为 BottomSheet：账本页常驻背景，Sheet 从底部滑入 | 关闭后回到账本且滚动位置不丢 |
| **F-2** | 新增/编辑**同源**：`/record` = 新建，`/record?id=<id>` = 编辑 | 一套组件、一套保存逻辑，不复制表单 |
| **F-3** | **删除迁移**：编辑态头部右侧 44×44「删除」→ 二次确认（**已确认形态：同一 Sheet 内删除确认态**，见 §14 P3）；列表行删除入口**移除** | 列表行只剩「点行 = 编辑」一个动作 |
| **F-4** | Sheet 补**退场动画**（320ms）+ **抓手/头部拖拽关闭**（阈值 + 回弹） | `05 §11.6`；1.4.2 的 N3 欠账 |
| **F-5** | **键盘联动**：备注聚焦 → 收键区、保存条贴系统键盘上沿；收起 → 恢复 | `visualViewport` + `--cl-kb-height`，禁止 `100vh` 硬算 |
| **F-6** | **离开确认**：有改动时点取消/遮罩外关闭/返回 → footer 内 44 高 inline bar「放弃这笔记录？」 | 不是嵌套 Sheet；空白新建不打扰 |
| **F-7** | 保存中 `busy`：禁止 Esc / 拖拽 / 取消 / 重复提交，按钮显示「保存中…」 | 只产生一条账单 |
| **F-8** | 状态齐全：加载骨架、校验错误、保存失败留在 Sheet 可重试、账单不存在错误卡 | 06 §3.3 R3/R4/R6/R7 |

### 1.2 明确不做（防止范围蔓延）

- 不改 IndexedDB Schema / 账单数据结构 / 备份 JSON 格式 / 金额精度（逐分整数）。
- 不改 PWA 配置、Service Worker、404 还原逻辑（`src/router/github-pages.ts` 不动）。
- 不引生产依赖：不装 focus-trap / 动画库 / 手势库（原生 `<dialog>` + pointer events 足够）。
- 不做草稿持久化、回收站、撤销删除（M4 才考虑）。
- 不做统计页/设置页改版（1.4.5+），不改统计口径。
- 不做 Sheet 的「形态二」（半高/多档位）——`BottomSheet` 只有 form / confirm 两种变体；记账删除**不使用** confirm 变体（同一 Sheet 内确认态，见 §14 P3）。

---

## 2. 现状与可复用件（先看事实，再谈改法）

### 2.1 直接复用（不重写）

| 复用件 | 位置 | 用法 |
|---|---|---|
| `BottomSheet.vue` | `src/components/BottomSheet.vue`（286 行） | 已有：`open` / `title` / `variant` / `closeOnBackdrop` / `closeOnEsc`；emits `update:modelValue` / `close(reason)` / `closed`；原生 `<dialog>` + `showModal()` 焦点陷阱 + `html.cl-sheet-open` 滚动锁 + 焦点归还。**本阶段只增强，不重写** |
| `saveRecord()` | `src/views/record-save.ts`（49 行） | 纯流程：`setSaving` → 构建 `Transaction`（编辑保留 `createdAt`）→ `save` → `navigate` → 失败 `setError`。**接口不变**，只换 `navigate` 的实现 |
| 金额纯函数 | `src/domain/money.ts` | `parseYuan` / `isValidAmountFen` / `applyAmountKey` / `formatFenInput` —— 键区与校验全部复用，**不新写金额逻辑** |
| 日期纯函数 | `src/domain/date.ts` | `localDate` / `isFutureLocalDate` / `isValidLocalDate` |
| 仓储 | `src/repositories/ledger.ts` | `categories()` / `get(id)` / `save()` / `remove(id)` —— **不改** |
| 表单校验 | `src/views/RecordView.vue:26-38` | `amountFen` / `amountError` / `dateError` / `canSave` 计算逻辑整体搬进 `RecordSheet`，行为不变 |
| Toast | `src/views/LedgerView.vue:27-28,92-98,174` + `?saved=1` | 保存成功后 `router.push({ path: '/', query: { saved: '1' } })`，账本页显示「已保存」1.8s（现有机制） |

### 2.2 缺口清单（本阶段必须补齐）

| # | 缺口 | 证据 |
|---|---|---|
| G-1 | Sheet 只有进入动画，无退场动画、无拖拽关闭 | `BottomSheet.vue:161-205`（只有 `cl-sheet-in`） |
| G-2 | 无 `busy` / `preventClose`，保存中仍可关 | `requestClose()` 未判断提交态 |
| G-3 | 初始焦点固定 `panel`，confirm 变体应是「取消」 | `BottomSheet.vue:66` |
| G-4 | 无 `visualViewport` 键盘联动 | 全仓 grep 无 `visualViewport` |
| G-5 | 路由扁平，`/record` 会卸载账本页 | `src/main.ts:15-18`；`App.vue:15` 用 `route.path === '/record'` 判 bare |
| G-6 | 无离开确认，取消即丢草稿 | `RecordView.vue:48` `goBack()` 直接 push |
| G-7 | 删除用 `window.confirm`，列表行内也有删除 | `RecordView.vue:87-96`、`LedgerView.vue:79-86` |
| G-8 | 记账页是旧样式（键帽 42、标题 26、硬编码色值 6 处） | `RecordView.vue:143-217` |

---

## 3. 关键决策（含与设计文档的取舍）

| # | 决策 | 选择 | 理由 / 代价 |
|---|---|---|---|
| **D1** | Sheet 呈现方式 | **嵌套子路由**：`'/'` 的 children 加 `{ path: 'record', component: RecordView, meta: { overlay: true } }`；`RecordSheet` 内部 `Teleport to='body'` | 账本页常驻、URL 仍是 `/record`（深链与 404 还原不变）；`08 §2.3` 首选方案。备选：扁平路由 + 双 `<RouterView>`（若嵌套路由出问题） |
| **D2** | Sheet 打开时主导航 | **隐藏**顶栏与 TabBar（用户 F4 已定） | 与 `05 §11.8`「露出两枚胶囊」不同：用户明确要求记账态隐藏主导航，按用户执行；若要改回只露胶囊，`App.vue` 改 1 行 |
| **D3** | 删除确认方式 | **`BottomSheet variant='confirm'`**（不用 `window.confirm`） | `06 §3.3 R11` 明确禁止 `confirm()`；默认焦点在「取消」；**2026-12-14 确认：不叠加第二个 Sheet，改为同一 Sheet 内确认态（见 §14 P3）** |
| **D4** | 保存成功反馈 | 保留 `?saved=1` → 账本页 Toast | 现成机制、零新依赖；全局 Toast 放 1.4.5 做 |
| **D5** | 遮罩点击 | form **不关闭**；confirm 关闭 | `05 §11.5`（防丢草稿）；1.4.2 已是该默认行为 |
| **D6** | 金额输入 | 继续用**自定义键区**（不是 `<input>`），因此永不唤起系统键盘 | 现状即如此；改成 input 会同时引入缩放与键盘两个问题 |
| **D7** | 离开确认形态 | footer 内 **44 高 inline bar**（「放弃这笔记录？」+ 继续编辑 / 放弃），不是嵌套 Sheet | `05 §11.6` 明确要求 inline bar |
| **D8** | 保存中能否关闭 | **不能**（Esc / 取消 / 拖拽 / 遮罩全部失效） | `05 §11.5` 禁用态 |
| **D9** | 状态归属 | 不引入 store：表单状态在 `RecordSheet` 局部；编辑 id 从 `route.query.id` 读；关闭 = `router.push('/')` | 与 `08 §2.4` 一致 |
| **D10** | 关闭后账本刷新 | `LedgerView` watch `route.path`：从 `/record*` 回到 `/` 时重载当前月 | 账本页常驻后不再靠重新挂载刷数据，必须显式刷新 |
| **D11** | 编辑态分类已停用（`06 R9`） | **本阶段只做最小提示**：若回填分类不在 `available`，网格末尾补一个禁用态占位并保留选中，保存不丢分类 | 完整「恢复默认分类」入口放 1.4.5；避免本阶段扩大分类管理范围 |

---

> **决策状态（2026-12-14）**：D2 / D3 / D4 已由用户最终确认。**D3 形态变更**：删除确认不再叠加第二个 Sheet，改为**当前 Sheet 内切换到确认态**；其余 D 项不变。详见 §14（决策源见 [00-decisions-and-mapping.md](00-decisions-and-mapping.md) §7）。

## 4. 组件结构

```text
src/views/RecordView.vue            路由壳（薄）：读 query.id → 渲染 RecordSheet，不做业务
                                    └─ 保留的原因：08 §2.3 要求子路由组件稳定、深链直接命中

src/components/RecordSheet.vue       记账 Sheet（新增，核心）
  ├─ <BottomSheet variant='form' :busy='saving'>   容器：三段布局 + 关闭路径 + 拖拽
  ├─ <RecordFormFields>             中部表单：分段 / 金额 / 分类网格 / 日期 / 备注
  ├─ <NumberPad>                    footer：3×4 键区（emits key）
  ├─ <button class='cl-primary-btn'> footer：唯一的保存入口
  ├─ 离开确认 inline bar             footer 上方 44 高
  └─ 删除确认态（mode='delete-confirm'，同一 Sheet 内切换；§14 P3）

src/components/RecordFormFields.vue  纯展示 + v-model（无仓储、无路由、无保存）
src/components/NumberPad.vue         纯展示键区（不碰金额逻辑）

src/components/sheet-gesture.ts      纯函数：拖拽位移 → 关闭/回弹判定（可单测）
src/components/keyboard-viewport.ts  纯函数：visualViewport → --cl-kb-height / 键盘态判定（可单测）
src/composables/useVisualViewport.ts 组合式：监听 + 写 CSS 变量 + 卸载清理
```

**为什么不多不少这四个新文件**：

- `RecordSheet` 承载状态（草稿、保存、删除、离开确认），不拆碎，避免表单状态散落。
- `RecordFormFields` + `NumberPad` 让 Sheet 主文件保持可读（预计 ≤380 行）；两者都是纯展示，好测。
- `sheet-gesture.ts` / `keyboard-viewport.ts` 把「难以在 happy-dom 里模拟」的手势与视口计算抽成纯函数——这是本阶段可测性的关键。

---

## 5. 文件改动预估

### 5.1 新增（8 个，生产代码 5 + 测试 3）

| 文件 | 预估行数 | 职责 |
|---|---:|---|
| `src/components/RecordSheet.vue` | ~340（§14 P3 后 ≈370） | Sheet 状态机：加载/校验/保存/删除确认态/离开确认/键盘态 |
| `src/components/RecordFormFields.vue` | ~160 | 分段、金额显示、分类网格、日期与备注字段 |
| `src/components/NumberPad.vue` | ~70 | 3×4 键区，44×44 以上，`:active` 反馈 |
| `src/components/sheet-gesture.ts` | ~55 | `shouldCloseOnDrag(distance, velocity)` / `rubberBand(dy)` |
| `src/composables/useVisualViewport.ts` | ~75 | 监听 `visualViewport` resize/scroll，写 `--cl-kb-height`，暴露 `keyboardOpen` |
| `src/components/keyboard-viewport.ts` | ~40 | 纯函数 `kbHeight(vv)`、`isKeyboardOpen(vv, layoutH)` |
| `tests/unit/record-sheet.test.ts` | ~200 | 组件测试（见 §7.1） |
| `tests/unit/sheet-gesture.test.ts` + `keyboard-viewport.test.ts` | ~90 | 纯函数测试 |

### 5.2 修改（9 个）

| 文件 | 变更 | 说明 |
|---|---|---|
| `src/components/BottomSheet.vue` | +150/−40 | 退场动画（`closing` 状态 + animationend/超时兜底）、`busy`、`initialFocus`、拖拽关闭（仅抓手/头部）、`--cl-kb-height` 接入 |
| `src/views/RecordView.vue` | 重写（218 → ~50） | 只保留路由壳与 `router.push('/')` 关闭逻辑；旧表单与样式全部迁走（`.record-*` 旧规则随之从 `base.css` 删除） |
| `src/main.ts` | +6 | 嵌套子路由 + `meta.overlay` |
| `src/App.vue` | +8/−4 | `isBare` → `route.meta.overlay`；overlay 打开时隐藏顶栏/TabBar |
| `src/views/LedgerView.vue` | +18/−22 | 移除行内删除（模板 + 样式 + `remove()` + `@delete`）；`openEdit` 保持 `/record?id=`；新增「从 /record 回到 / 时重载」watch |
| `src/styles/components.css` | +70 | `.cl-sheet-dirty` / `.cl-segment` / `.cl-amount-*` / `.cl-cat-grid` / `.cl-field` / `.cl-keypad` / `.cl-primary-btn`（全部只引用 token） |
| `src/views/record-save.ts` | +15 | 仅加 `deleteRecord(id, effects)` 纯流程（确认→remove→navigate），供删除路径复用与单测 |
| `src/styles/base.css` | −约 12 组规则 | 删账本页之外**已无人使用**的 `.record-page` 表单类（保留 `.category-grid` 等被 Sheet 复用的部分需先 grep 确认） |
| `tests/unit/{ledger-components,ledger-contract,bottom-sheet}.test.ts` | 修改 | 见 §7.2 |

**合计预估**：生产代码新增约 **+930 行**、删除约 **−80 行**；测试新增约 **+330 行**。构建体积预算：JS gzip **+≤12 KB**、CSS gzip **+≤4 KB**（超过则先查是否重复样式）。

---

## 6. 分步实施顺序（TDD，每步都可独立验证）

| 步骤 | 内容 | 先写的测试 | 完成判据 |
|---|---|---|---|
| **S0** | 建分支/基线确认（需授权） | — | `npm test` 128 绿、`git status` 已知 |
| **S1** | 纯函数：`sheet-gesture.ts`、`keyboard-viewport.ts` | `tests/unit/sheet-gesture.test.ts`、`keyboard-viewport.test.ts` | 纯函数测试绿 |
| **S2** | `BottomSheet` 增强：退场动画、`busy`、`initialFocus`、拖拽关闭 | 扩 `bottom-sheet.test.ts` 4 例 | 既有 7 例不红 + 新增绿；`prefers-reduced-motion` 归零 |
| **S3** | 路由 overlay + `App.vue`（`meta.overlay`、隐藏导航） | `shell-contract.test.ts` 增契约 | 深链 `/record?id=` 仍可直达；切到 `/` 恢复导航 |
| **S4** | `RecordFormFields` + `NumberPad` | `record-sheet.test.ts` 先写「渲染/交互」部分 | 字段与键区交互绿 |
| **S5** | `RecordSheet` 接线：复用 `saveRecord`/`money`，补删除确认态、离开确认、错误态 | `record-sheet.test.ts` 全量 | 新建/编辑/失败/不存在/删除全覆盖 |
| **S6** | `LedgerView` 收尾：移除行内删除、刷新 watch；`record-save` 的 delete 流程 | 改 `ledger-components.test.ts`、`ledger-contract.test.ts` | 全量 128+ 绿 |
| **S7** | 键盘联动 + headless 实测 + 真机回归 | `useVisualViewport` 相关 | §8 DoD 全过；[04](04-iphone-acceptance.md) A/B 组复验 |

每步结束跑：`npm test && npx vue-tsc -b && npm run build`（与 1.4.2/1.4.3 相同门禁）。

---

## 7. 测试方案

### 7.1 新增用例清单

| 测试文件 | 用例（编号可作 it 名称） | 数量 |
|---|---|---:|
| `sheet-gesture.test.ts` | 位移 < 阈值回弹；位移 ≥ 阈值关闭；速度 ≥ 0.5px/ms 即使位移不足也关闭；向上拖不关闭且位移钳制为 0 | 4 |
| `keyboard-viewport.test.ts` | 无视口变化时键盘关；高度差 > 100 视为键盘开；返回高度差；`offsetTop` 参与计算 | 4 |
| `record-sheet.test.ts` | ① 新建默认：支出 + 第一个分类 + 今天 + 空金额 + 保存禁用 ② 编辑态回填金额/类型/分类/日期/备注 ③ 输入金额后 `canSave` 变真 ④ 保存调用 `saveRecord` 且成功后关闭并跳 `/`（带 `saved=1`） ⑤ 保存失败：留在 Sheet、显示错误、按钮恢复 ⑥ 保存中：按钮禁用 + 取消/Esc 被拦（`busy`） ⑦ 编辑态点删除 → 同一 Sheet 切到删除确认态（不立即删）→ 取消回到编辑态且草稿保留 / 确认调 `remove` 并关闭 ⑧ 账单不存在：错误卡 + 无键区/保存 ⑨ 有改动点取消 → 出现「放弃」bar；点「继续编辑」不关；点「放弃」关闭 ⑩ 空白新建点取消直接关（无 bar） ⑪ 未来日期/金额 0 禁用保存并给提示 ⑫ 金额键区输入合规（小数点/退格/超 9 位拒绝） ⑬ 确认态下重复点「确认删除」只调一次 `remove`（删除中禁用） ⑭ 取消确认态后金额/分类/日期/备注与保存可用性保持不变 | 14 |
| `bottom-sheet.test.ts`（扩） | ⑬ `busy` 时取消/遮罩/Esc 都不关 ⑭ `initialFocus='cancel'` 时焦点在取消按钮 ⑮ 关闭时进入 `closing` 并在结束后发 `closed`（一次） ⑯ `prefers-reduced-motion` 时立即 `closed` | 4 |
| `shell-contract.test.ts`（扩） | ⑰ `main.ts` 的 `record` 是 `/` 的子路由且带 `meta.overlay` ⑱ `App.vue` 用 `meta.overlay` 判断而不是 `route.path === '/record'` ⑲ overlay 打开时顶栏与 TabBar 都不渲染 ⑳ Sheet 代码里 0 处 `backdrop-filter` | 4 |
| `ledger-contract.test.ts`（改） | 原「编辑与删除走原有流程」改为：行点击 → `/record?id=`；`LedgerView` 源码**不含** `confirm(` 与 `ledgerRepository.remove` | 1（替换） |
| `ledger-components.test.ts`（改） | 原 2 个「行内删除」用例替换为：行内**没有** `.cl-row-delete`；点行只发 `edit` | 2（替换） |
| `record-save.test.ts`（扩） | 新增 `deleteRecord`：成功顺序、失败不改动、不吞异常 | 3 |

**预计用例数**：128 → **约 160–162**（净增 32–34，替换 3 个旧断言；含 §14 P3 新增的 2 条删除确认用例）。

### 7.2 现有断言必须改的地方（提前列出，避免「改绿测试」）

| 文件:行 | 现断言 | 1.4.4 后 | 原因 |
|---|---|---|---|
| `tests/unit/ledger-components.test.ts:65-82` | 行内有 `.cl-row-delete`、点 × 发 `delete` | 改为「行内无删除按钮」 | F-3 删除迁移 |
| `tests/unit/ledger-contract.test.ts:97-103` | `LedgerView` 含 `confirm(`、`ledgerRepository.remove(id)`、`@delete` | 改为「`LedgerView` 不再含这三者，只保留 `path: '/record'` 与 `@edit`」 | 同上 |
| `tests/unit/bottom-sheet.test.ts` 既有 7 例 | 关闭即时、无 `closing` | 保持语义（仍断言最终 `closed` 一次），仅补动画相关断言 | 新行为不改变既有契约 |

> 原则：**只改「因行为变更而失效」的断言，不降低阈值、不删测试**。每一处修改在提交信息里写明原因。

### 7.3 保持不变（防止误伤）

`money.test.ts`(8)、`date.test.ts`(6)、`backup.test.ts`(18)、`ledger.test.ts`(6)、`record-save.test.ts`(6)、`tokens.test.ts`(9)、`github-pages.test.ts`(5)、`app-tab-bar.test.ts`(5)、`month-stepper.test.ts`(4)、`ledger-summary.test.ts`(10) 全部不改。

### 7.4 headless 实测（CDP，脚本模式同 1.4.3）

| 项 | 方法 | 预期 |
|---|---|---|
| Sheet 几何 | `getBoundingClientRect` | 面板顶 **99**（390×844）、圆角 30、抓手 36×5、宽 390/max 680 |
| 三段结构 | 滚动中部表单，读顶/底段 y | 顶段与 footer 不动，只有 body `scrollTop` 变 |
| 保存按钮 | 计算 y | 390 档 750–802（顶 ≥660）；375 档 718–770 |
| 键盘态模拟 | `Emulation.setDeviceMetricsOverride` 把视口高度改 508 + mock `visualViewport` | 键区隐藏、保存条在 508−8−52=448 附近；恢复后回 750 |
| 遮罩/退场 | 点取消后读 `closing` 类与最终 DOM | 320ms 后 dialog 移除，`html.cl-sheet-open` 解除 |
| 删除迁移 | 页面 DOM 扫描 | 列表行内 0 个删除按钮；编辑态头部 1 个 44×44 |
| 材质预算 | 全页 `backdrop-filter` 扫描 | **仍恰好 3 个**（Sheet 与遮罩为 0） |
| 尺寸档 | 375/390/430/1440 | 无横向溢出；1440 下 Sheet 居中 680 |

### 7.5 真机（本阶段必做，不可用 headless 代替）

按 [04-iphone-acceptance.md](04-iphone-acceptance.md) 复验 **A-1～A-11、B 组、C 组**，并新增：备注聚焦时键盘弹出 → 键区消失、保存条贴键盘、Sheet 不整页上移；键盘收起后滚动位置不跳；下滑抓手关闭；系统返回手势关闭 Sheet。

---

## 8. 验收标准（DoD）

- [ ] 新建：点 FAB → Sheet 滑入，3 次点击内可保存；保存后 Sheet 关闭、账本对应分组/合计/统计同步、Toast「已保存」。
- [ ] 编辑：点行 → Sheet 回填全部字段；保存后 `createdAt` 不变、`updatedAt` 更新。
- [ ] 删除：只能从编辑态删除 → **同一 Sheet 切到删除确认态**（默认焦点「取消」）→ 确认后 Sheet 关闭并回账本、列表与合计同步；取消回到编辑态不删；删除中不可重复提交。
- [ ] 列表行内**无**删除按钮（44×44 触控扫描仍 0 个 <44）。
- [ ] 关闭路径：取消 / Esc / 抓手下滑 / 系统返回都能关；有改动时先出「放弃」bar；遮罩 form 不关。
- [ ] 保存中：全部关闭路径失效、按钮「保存中…」、只写一条。
- [ ] 键盘：备注聚焦 → 键区收起、保存按钮完整可见且不被键盘遮挡；收起后恢复，Sheet 上沿不跳。
- [ ] 错误：保存失败留在 Sheet 可重试；金额 0/格式错/未来日期有中文提示；账单不存在显示错误卡且无键区。
- [ ] 材质：全页 `backdrop-filter` 仍 3 处；Sheet/遮罩/卡片无模糊；新增样式 0 硬编码色值、0 暗色媒体查询、0 `!important`。
- [ ] 结构：不改 IndexedDB Schema / 备份 JSON / 金额精度；`backup.test.ts`、`money.test.ts` 全绿。
- [ ] 路由：`/record` 与 `/record?id=` 深链直达；刷新后行为一致；404 还原测试不改仍绿。
- [ ] 自动化：`npm test`（约 160–162 例）、`npx vue-tsc -b`、`npm run build` 全绿；体积增量在 §5.2 预算内。
- [ ] 真机：04 的 A/B/C 组按新行为复验通过。

---

## 9. 风险与缓解

| # | 风险 | 概率/影响 | 缓解 |
|---|---|---|---|
| R1 | 嵌套路由影响深链、刷新、404 还原 | 中/高 | 子路由用相对路径 `record`（URL 不变）；`github-pages.test.ts` 不动即为回归；先在 S3 单独验证深链 |
| R2 | 账本页常驻后数据不刷新（保存/删除后仍是旧列表） | 高/高 | D10 的 route watch + `record-sheet.test.ts` 场景 + headless 实测「保存后列表变了」 |
| R3 | iOS 软键盘与 Sheet 高度冲突（**本阶段最难**） | 高/中 | 只用 `visualViewport`；footer 不用 `position: fixed`；真机 375/390/430 三档各验一次；失败降级为「键盘态只保留保存条」 |
| R4 | 拖拽关闭与内部滚动打架 | — | **已失效**：1.4.4a 起改为 Modal，拖拽关闭已移除（见 08 报告）；此行仅保留作历史记录 |
| R5 | 退场动画期间路由切换导致闪烁/双实例 | 中/中 | `closing` 状态内阻止再次 open；动画结束或 400ms 兜底后再 `closed`；路由 push 放在 `closed` 之后 |
| R6 | 现有 7 个 `BottomSheet` 测试因新行为变红 | 中/低 | 默认参数保持旧语义（动画只加 CSS + 状态类），先跑旧测试再改 |
| R7 | 删除入口迁移后找不到删除（可用性） | 中/中 | 编辑态头部右侧 danger 文字 44×44 + 确认态里显示金额/分类/日期摘要、默认焦点在「取消」；真机验收必查 |
| R8 | 构建体积超预算 | 低/低 | 预算 +12KB JS gzip；超了先查是否重复引入样式/组件 |
| R9 | 关闭后焦点归还到已被路由替换的元素 | 中/低 | 打开前记录触发元素；路由切换后若 `document.contains` 为假，焦点回落到页面标题 |
| R10 | `visualViewport` 高频触发导致卡顿 | 低/中 | rAF 节流 + 只在差值 > 40px 时写变量 |
| R11 | 分类已停用（`06 R9`）只做最小提示，编辑可能保存用户看不见的分类 | 低/中 | D11 已标为最小实现并在本文件登记，1.4.5 补「恢复默认分类」；保存时保留原分类不静默替换 |

---

## 10. 回滚方案

- 数据层零改动（Schema/备份/金额不变）→ **无数据回滚风险**。
- 代码按 S1–S7 拆成 3 个提交（见 §12），任一提交可单独 revert；最坏情况 revert 全部 3 个即回到 1.4.3 的整页记账。
- 路由改动集中在 `main.ts` 6 行 + `App.vue` 4 行，回滚成本低。

---

## 11. 需要你拍板的 3 个点（不阻塞方案，但实施前要定）

> **2026-12-14 更新：三项均已拍板（P1 / P2 / P3），结论见 §14；下表保留原问题作为历史记录。**

| # | 问题 | 我的建议 | 备选 |
|---|---|---|---|
| **P1** | 保存成功反馈：沿用 `?saved=1` + 账本页 Toast，还是本阶段就做全局 Toast？ | **沿用现机制**（改动最小、可立即回滚） | 全局 Toast 提前到 1.4.4（多 1 个组件与 1 组测试） |
| **P2** | Sheet 打开时是否隐藏顶部胶囊？（用户 F4 说隐藏主导航；`05 §11.8` 说露出胶囊） | **按 F4 隐藏顶栏 + TabBar** | 只露顶部两枚胶囊（`App.vue` 改 1 行，但账本被压暗后胶囊仍可点，需接受误触） |
| **P3** | 删除确认是否接受多一层 Sheet？ | **接受**（`06 R11` 明确禁止 `window.confirm`，且删除不可撤销） | 用 `window.confirm`（最快，但违反设计规范与「不打断」原则，不建议） |

---

## 12. 工时估算与提交拆分建议（**提交需你单独授权**）

| 阶段 | 内容 | 预估 |
|---|---|---:|
| S1–S2 | 纯函数 + BottomSheet 增强 | 0.6 人日 |
| S3 | 路由 overlay + App.vue | 0.4 人日 |
| S4–S5 | 表单组件 + RecordSheet 状态机 | 1.2 人日 |
| S6 | LedgerView 收尾 + 删除迁移 + 测试更新 | 0.5 人日 |
| S7 | 键盘联动 + headless 实测 + 真机回归 | 0.6 人日 |
| **合计** |  | **≈3.3 人日**（含测试与实测，不含真机返工） |

**建议拆 3 个提交**（历史上按 1.4.4 单阶段拆分；1.4 收尾后的最终提交方案以 [13-phase-1.4-final-closure-report.md](13-phase-1.4-final-closure-report.md) §5 为准）：

| 提交 | 内容 | 文件 |
|---|---|---|
| **C1** | Sheet 能力补齐（无行为接入，纯增强） | `BottomSheet.vue`、`keyboard-viewport.ts`、`useVisualViewport.ts`、`components.css`（sheet 部分）、`bottom-sheet.test.ts`、两个纯函数测试 |
| **C2** | 路由 overlay + 记账 Sheet 接入（新建/编辑同源） | `main.ts`、`App.vue`、`RecordView.vue`、`RecordSheet.vue`、`RecordFormFields.vue`、`NumberPad.vue`、`record-save.ts`、`record-sheet.test.ts`、`shell-contract.test.ts` |
| **C3** | 删除迁移 + 本地清理 + 断言更新 | `LedgerView.vue`、`RecordSheet.vue`（同一 Sheet 内删除确认态）、`base.css`（旧 `.record-*` 清理）、`ledger-components.test.ts`、`ledger-contract.test.ts`、`record-save.test.ts` |

> 提交前必须：`git status` / `git diff` / `git diff --cached` 三查 + 三件套全绿 + 真机 A/B/C 组通过。**本轮无提交授权，不会执行。**

---

## 13. 状态

- 改动：新增 `design/phase-1.4/05-phase-1.4.4-plan.md`（本文件）；`src/` 与 `tests/` 未改一行
- 提交：未提交（本方案未产生任何提交）
- 推送：未推送
- 发布：未发布
- 后台任务：无
- 2026-12-14 追加：仅本文件新增 §14 与「已确认」标注；仍未实施、未提交（详见 §14.4）

---

## 14. 最终决策确认（2026-12-14，用户拍板）

> 本节为**追加**，§0–§13 保留原样作为历史方案。决策源见 [00-decisions-and-mapping.md](00-decisions-and-mapping.md) §7；**本节是施工展开**，两处必须一致。凡与前文冲突处以本节为准——实际冲突只有 D3 一处，见 §14.2。

### 14.1 三项决策与落地要求

| # | 决策 | 落地要求 | 验收方式 |
|---|---|---|---|
| **P1** | 保存成功反馈 | **沿用 `?saved=1`**：保存成功 → `router.push({ path: '/', query: { saved: '1' } })` → 账本页沿用现有 `.ledger-toast`（1.8s「已保存」）；**不引入全局 Toast、不加生产依赖** | 单测：保存后 push 的 query 为 `{ saved: '1' }`；真机：保存后回账本并出现「已保存」 |
| **P2** | Sheet 打开时导航状态 | `App.vue`：`isBare = computed(() => Boolean(route.meta.overlay))`；**顶部品牌胶囊、月份胶囊、TabBar 全部 `v-if='!isBare'`**；关闭 Sheet（路由回 `/`）后自动恢复完整主页 | 契约测试：`main.ts` 子路由带 `meta.overlay`、`App.vue` 三处 `v-if`；真机：A-7 / A-8 复验 |
| **P3** | 删除确认交互 | **同一 Sheet 内切换确认态**，不新建第二个 Sheet、不用 `window.confirm`：`RecordSheet` 增加 `mode`（`'edit'` / `'delete-confirm'`）；确认态显示金额/分类/日期摘要 +「删除后无法恢复」；按钮=取消（默认焦点）/ 确认删除（danger）；删除中禁用；确认 → `ledgerRepository.remove` → 关闭 Sheet 回账本；取消 → 回 `edit` 且草稿不丢 | 单测：⑦ / ⑬ / ⑭；真机：编辑态删除全流程 |

**P3 的 7 条用户要求逐条对应**：

| # | 用户要求 | 实现落点 |
|---|---|---|
| 1 | 点击删除 | 编辑态头部右侧 44×44「删除」按钮（`mode = 'delete-confirm'`） |
| 2 | 当前 Sheet 切换为删除确认状态 | 同一 `<dialog>` 内模板条件切换；不挂载第二个 `BottomSheet` |
| 3 | 明确删除提示 | 摘要（金额 / 分类 / 日期）+ 固定文案「删除后无法恢复」；不用系统 `confirm()` |
| 4 | 取消 / 确认删除 | 底部或头部两个按钮；默认焦点「取消」；「确认删除」用 `--cl-danger` 语义 |
| 5 | 确认后删除并返回账本 | `await ledgerRepository.remove(id)` 成功后关闭 Sheet + `router.push('/')`；失败留在确认态并显示中文错误 |
| 6 | 取消后恢复编辑状态 | `mode = 'edit'`；金额/类型/分类/日期/备注原样保留，保存按钮状态按原 `canSave` 计算 |
| 7 | 删除过程禁止重复提交 | `deleting` 标志 + 两个按钮 `disabled`；重复点击直接 return；`busy` 期间取消也不生效 |

### 14.2 与原始方案的唯一差异（D3）

| 原方案（§3 D3 / §4 / §8） | 最终形态（P3） | 影响 |
|---|---|---|
| 同级再开一个 `BottomSheet variant='confirm'`，确认后「两个 Sheet 都关闭」 | **不新建 Sheet**；当前 Sheet 内切换确认态，确认后只关一个 | 少一个 dialog 实例、少一层焦点切换；`BottomSheet` 的 `confirm` 变体仍保留（1.4.5 设置页恢复用），记账删除**不用它** |
| 测试 ⑦ 断言「弹出 confirm」（第二个 Sheet 出现） | 断言「同一 Sheet 出现删除确认态」 | 用例数 12 → 14（见 §14.3） |

### 14.3 对 §5 / §7 / §12 的影响

| 项 | 变化 |
|---|---|
| `RecordSheet.vue` | +约 30 行（`mode` 状态 + 确认态模板 + `deleting` 标志），总计约 370 行；§5.1 的 340 行估算相应上浮 |
| `BottomSheet.vue` | **不受影响**：仍只做与 P3 无关的增强（退场 / `busy` / `initialFocus` / 拖拽），不新增 confirm 相关代码。补充：`initialFocus` 保留给 1.4.5 的 confirm 变体；P3 删除确认态的「默认焦点在取消」由 `RecordSheet` 在切换 `mode` 时直接 focus 取消按钮实现 |
| `record-sheet.test.ts` | ⑦ 改写 + 新增 ⑬「重复确认只删一次」、⑭「取消后草稿与保存可用性不变」→ **12 → 14 条** |
| 全库用例 | 128 → **约 160–162**（原估 158–160，再 +2） |
| 提交拆分 | C1 / C2 不变；C3 中 `RecordSheet.vue` 的描述改为「同一 Sheet 内删除确认态」（已同步 §12） |
| 风险 | §9 R7 的缓解措施已改为「确认态显示摘要 + 默认焦点取消 + danger 按钮」（已同步） |

### 14.4 状态（2026-12-14 决策同步轮）

- 改动：仅 `design/phase-1.4/05-phase-1.4.4-plan.md`（本节 + §0/§1/§3–§5/§7–§13 的行内「已确认」标注）与 `design/phase-1.4/00-decisions-and-mapping.md`（§7 + §1 状态单元格）；`src/`、`tests/`、`package*.json` **未改**
- 提交：未提交（本轮无 commit / push / deploy 授权）
- 推送：未推送　·　发布：未发布
- 后台任务：无
- 闸门：**等 iPhone 12 真机验收结果**（[04-iphone-acceptance.md](04-iphone-acceptance.md)）；验收通过且获得「开始实施」授权后，才按 §6 的 S1–S7 开工
