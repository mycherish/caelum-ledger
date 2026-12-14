# Phase 1.4 最终收尾报告 — 验收、遗留审计、Git 计划与 iOS 前置评估

> 日期：2026-12-14（Asia/Shanghai，验收策略调整与部署后安排）
> 基线：`main` / HEAD `18807f3`（C1–C3 已提交；领先 `origin/main` 4 个提交）/ 暂存区为空。
> 范围：1.4.4d 真机盘点、验收策略调整、Phase 1.4 验收状态、遗留审计、质量门禁、Git 基线、正式部署后验收计划、iOS 前置评估。
> 边界：本轮**只做文档与计划调整，不改生产代码/测试/PWA 配置/package，不执行 Git 写操作**；真机验收统一推迟到正式部署后（§14）。文档更新尚未提交，需另行授权。C1–C3 提交后无代码改动。

## 0. 结论速览

| 项目 | 结论 |
|---|---|
| 1.4.4d 代码实现 | ✅ 日期显示值 = 普通 DOM 文本，原生 `input[type=date]` 透明覆盖整行负责系统 picker；Body/Footer 未改结构 |
| 1.4.4d 自动化 | ✅ **179 例 / 18 文件**通过（修复前 176 + A1/A2 回归 3 条），tsc 0，build 通过，Headless Chromium 78/78 |
| 1.4.4d 真机验收 | ⚠️ **仅 PWA Standalone 环境级 PASS**（用户 2026-12-14 整体性确认：PWA 可用、主要点击问题已解决、新建/编辑/删除等主要功能基本正常）；**T1–T9 0/9、Safari 0/9、离线 0/9，部署提交与构建版本待核对**；不能关闭 1.4 |
| 真机验收策略 | **统一推迟到正式部署后**：不搭建 Mac 本地 HTTPS、不使用局域网 HTTP、不为测试修改 PWA 配置；部署完成后按 §14 执行 PWA 优先、Safari 独立的逐项验收 |
| Phase 1.4 完成度 | 代码实现 100%（1.4.1–1.4.4d，C1–C3 已提交）；自动化 100%（179 例、tsc 0、build 通过）；真机逐项验收 **0/9**（PWA 环境级 1 项 PASS）、Safari **0/9**、离线专项 **0/9**；统一推迟到正式部署后 |
| Phase 1.4 遗留问题 | 9 类已审计：A 类 5 项中 **A1/A2 已修复、A5 已完成**；A3 真机验收未关闭、A4 目录去留已按 C1–C3 处理（截图/diagnostics 不入库）；B 类归 1.4.5/1.4.7；C 类归 iOS 阶段 |
| Git 工作区 | C1–C3 已提交；HEAD `18807f3`；领先 `origin/main` **4**；工作区仅 96 个约定不入库文件（93 截图 + 3 diagnostics）+ 本轮文档更新（未提交） |
| 提交拆分 | ✅ **C1–C3 已执行**（2 / 40 / 30 文件）；截图与 diagnostics 未入库；未 push、未 tag、未部署 |
| iOS 前置评估 | ✅ 已完成 [design/ios/00-ios-readiness-assessment.md](../ios/00-ios-readiness-assessment.md)；无 Go 后端、领域逻辑可移植、数据层需先接口化 |
| 进入 iOS POC | ⚠️ **技术调研与 POC 方案设计可提前进行；正式立项暂不启动**：需 Phase 1.4 部署后真机验收通过、基线稳定、Xcode/开发者账号/真机确认；第一阶段仍为 Swift + WKWebView 独立壳，不同时做 CloudKit 家庭共享或原生数据层改造 |
| 提交状态 | **C1–C3 已提交（本地）**；未推送、未打 tag、未部署；本轮文档更新未提交 |

## 1. 1.4.4d 最终验收

### 1.1 代码核查（逐项）

| 核查点 | 结论 | 证据 |
|---|---|---|
| 日期显示值使用普通 span | ✅ | `src/components/RecordFormFields.vue:112`（`.cl-field-value`，`aria-hidden="true"`） |
| 原生 date 保留系统选择器能力 | ✅ | `RecordFormFields.vue:113-121`：`type="date"`、`:value`、`:max`、`:disabled`、`@input` 全保留；仅 `.cl-field-input--date` 透明绝对定位 |
| 日期与备注统一行布局 | ✅ | 两行同为 `.cl-field-row` + `.cl-field-name` + `.cl-field-control`（`RecordFormFields.vue:109-137`） |
| 行高 / 标签列 / 输入边界一致 | ✅ | 行 `min-height:50px`、标签列 `min-inline-size:32px`、控件区 `block-size:50px`（`:355-392`）；Headless 实测两行输入均为 x=92–342 |
| 未来日期限制 | ✅（有测试缺口） | `:max="maxDate"`（`:117`，`maxDate = localDate()`）；`RecordSheet.vue:69-77` 的 `dateError`/`canSave` 双重拦截；**没有专门断言未来日期的单测**（见 §3.2 A2 与 §3.3 测试缺口） |
| Body 底部滚动余量 | ✅ | `.cl-sheet-body` `padding: 8px 20px 20px`（`src/components/BottomSheet.vue:381`）；滚到底最后一行距 Body 底 20px |
| Footer 不覆盖内容 | ✅ | Footer 是 Body 的兄弟节点（`BottomSheet.vue:232-234`），非覆盖层；Headless 实测 Footer 顶边 = Body 底边 = y=505 |
| 滚动仅发生在 Body | ✅ | `.cl-sheet-body { flex:1 1 auto; min-height:0; overflow-y:auto }`（`:372-383`）；Header/Footer `flex:none` |

### 1.2 自动化与几何证据

- `npm test`：**18 文件 / 179 例通过**；
- `npx vue-tsc -b`：**0 错误**；
- `npm run build`：**通过**；
- Headless Chromium（脚本 `/tmp/verify-p144d.mjs`，不进入仓库）：**78/78 通过**、0 运行时错误；
- 日期几何：可见值与「日期」标签中心**均为 y=473**；日期值/备注输入均为 **x=92–342（宽 250）**；透明 date 盒 **250×50**，`position:absolute`、`opacity:0`；
- 滚动几何：编辑态 `scrollTop=max=64`；日期/备注卡 y=384–485；Footer 顶边 / Body 底边 **505 / 505**；最后一行 y=434–485，距 Body 底 20px；滚动后 Header y=55 不变。

### 1.3 真机验收状态（2026-12-14 盘点）

用户已确认：**iPhone 桌面 PWA 可正常使用，此前主要点击问题已解决**。这是**环境级可用性**，不等于 T1–T9 任一项通过；用户未提供逐项操作结果，且无法确认 PWA 实际加载的是哪个构建（C1–C3 未 push，GitHub Pages 默认不会包含新代码）。因此：

| 编号 | 验收内容 | 自动化旁证 | PWA Standalone | Safari |
|---|---|---|---|---|
| T1 | 日期行与备注垂直对齐 | Headless 中心差 0px | PENDING | PENDING |
| T2 | 日期整行点击弹原生 picker | Headless 命中透明 input | PENDING | PENDING |
| T3 | 选择后显示值同步 | 单测 + Headless | PENDING | PENDING |
| T4 | 未来日期不可选 | 代码双拦，无专门单测 | PENDING | PENDING |
| T5 | 日期/备注左右边界一致 | Headless x=92–342 | PENDING | PENDING |
| T6 | Body 滚到底最后一行完整 | Headless scrollTop=max | PENDING | PENDING |
| T7 | Footer 不遮挡 | Headless 505/505 | PENDING | PENDING |
| T8 | 取消 / 系统返回正常 | 单测 cancel/esc/backdrop/closing | PENDING | PENDING |
| T9 | 新建/编辑保存正常 | 179 例 + Headless 全流程 | PENDING | PENDING |

- **环境级 PASS**：PWA Standalone 启动/基本使用（仅此一项，不计入 T1–T9）；用户另确认新建/编辑/删除等主要业务功能“基本正常”，仍属整体性反馈，不作逐项签字；
- **失败项**：0；**需要重新验证**：0（T1–T9 从未签字，不属于重验）；
- **待核对**：设备型号/iOS 版本、部署提交、PWA 构建 hash、Service Worker 版本；
- **验收策略（2026-12-14 调整）**：**不搭建本地 HTTPS、不使用局域网 HTTP 做离线验证**；T1–T9、S1–S5 与离线专项统一推迟到 GitHub Pages 正式部署之后执行，详见 §14。

完整操作步骤与失败记录模板见 [14-phase-1.4.4d-iphone-acceptance-checklist.md](14-phase-1.4.4d-iphone-acceptance-checklist.md)。**Headless 只能证明 Blink 几何，不能替代 iOS WebKit 命中、picker、键盘与安全区行为。**

## 2. 全量质量门禁

| 命令 | 结果 |
|---|---|
| `npm test` | ✅ 18 文件 / **179 例**；dur 1.23s（修复前 176 例） |
| `npx vue-tsc -b` | ✅ 0 错误 |
| `npm run build` | ✅ 89 modules；CSS **50.90 kB（gzip 9.65）**；JS **251.77 kB（gzip 90.26）**；precache **11 项 / 341.82 KiB**（修复前 50.92 / 341.84） |
| `git diff --check` | ✅ exit 0 |
| 生产包 P144B 探针 | ✅ `grep -ril 'p144b' src public dist index.html` 为空 |

构建体积与 1.4.4d 报告基线完全一致，本轮文档改动不影响产物。

## 3. Phase 1.4 遗留问题审计

审计方法：CSS 选择器 ↔ 模板/TS 交叉引用、token 引用统计、`git diff`、现有 `dist/` 静态检查；不修改代码。完整过程稿保存在本地 `/tmp/audit-phase14-legacy.md`（临时文件，不入库），关键结论与证据已在本节展开。

### 3.1 分级总表

| # | 问题 | 结论 | 严重度 | 归属 |
|---|---|---|---|---|
| 1 | `color-scheme: light dark` | **未处理**（`src/` + `index.html` 0 命中）；暗色 `theme-color` 也缺 | 中 | **B（1.4.5）** |
| 2 | `base.css` 旧规则 | 75 条中 **35 条完全无引用（3,580 B / 48.9%）**；但统计/设置页仍依赖它，不能整段删 | 中 | **B（1.4.5/1.4.7）** |
| 3 | `.cl-app--bare` / `.cl-page--bare` | 规则仍在、**0 使用**；注释停留在 1.4.4 之前 | 低 | **B（1.4.7）** |
| 4 | P144B 诊断码 | **未进生产构建**；`diagnostics/` 未跟踪且未 gitignore | 低 | **A（提交前定去留）** |
| 5 | 未使用组件 / CSS / 测试 | 组件 0 未使用；CSS 死类 14 个（typography 11/14 未用）；**2 处测试反向锁死死规则 → A2 已修复** | 中 | **A（已修复）/ B（清理）** |
| 6 | 重复 Design Tokens | 4 条深色块与浅色同值冗余；19 个零引用 token；设置页仍用已废弃 `#a45c4f` | 低-中 | **B（1.4.7）** |
| 7 | 生产依赖 | **无多余项**：3 个 prod 全被 import，10 个 dev 均有使用 | — | 无需动作 |
| 8 | 未完成设计决策 | 11 项：M1 真机、DEC-1~5、目录/分支、透明度开关、停用分类恢复等 | 中-高 | **A/B/C 混合** |
| 9 | 其它技术债 | **1 个真实缺陷 → A1 已修复**；另有 5 项分层/API 债务 | 中 + 低 | **A（已修复）/ B（其余）** |

### 3.2 A 类：本轮已关闭 2 项，剩余 2 项待外部条件

**A1（真实缺陷，已修复 ✅）**：`RecordSheet.vue` 的删除失败提示使用 `.cl-form-error`，而该规则原先只存在于 `RecordFormFields.vue` 的 scoped 块，删除确认态匹配不到。修复方式：
- 将 `.cl-form-error` 提升到 `src/styles/components.css` 作为全局共享类（danger 色 / footnote 字阶 / line-height / margin 0），与 `.cl-inline-error` 并列；
- 从 `RecordFormFields.vue` scoped 块删除重复定义，表单错误提示自动使用同一共享类，视觉不变；
- 新增 2 条测试：`record-modal.test.ts` 断言共享样式存在且组件内不再私有定义；`record-sheet.test.ts` 模拟 `remove` 失败，断言删除确认态保留并渲染 `.cl-form-error[role=alert]`。

**A2（测试锁死已废弃行为，已修复 ✅）**：
- `ledger-contract.test.ts`：把「统计/设置/记账仍依赖」改为「统计/设置仍依赖」，移除 `.primary-button/.category-grid/.number-pad/.record-page` 四个已 0 引用的选择器；新增「记账已迁到 Modal + cl-* 组件」契约，断言 `RecordView → RecordSheet`、`RecordFormFields → .cl-cat-grid`、`NumberPad → .cl-keypad`，且三个文件不再出现旧类名。
- `tokens.test.ts`：从 `REQUIRED_TOKENS` 移除零引用的 `--cl-content-top` / `--cl-content-bottom`；token 定义本身保留到 1.4.7 清理。
- `shell-contract.test.ts`：检查后**无需修改**——其「115/124 必须用公式」断言与当前实现一致，且不依赖已废弃类。

**A3（真机验收，未关闭 ❌）**：T1–T9 仍是 1.4 的硬关闭条件，只能由人工在 iPhone 完成；按 2026-12-14 策略调整，统一安排在**正式部署后**执行（§14），本轮不做本地 / 局域网替代验证，也不代签（§1.3）。

**A4（未跟踪目录去留，待拍板 ⏳）**：`design/phase-1.3` + `design/phase-1.4`（16.6 MB、93 张截图）与 `diagnostics/`（32 KB）按 §5 的 C1–C3 方案处理：文档入库、截图与 diagnostics 不入库。

**A5（文档状态回填，已完成 ✅）**：已修正 `00-decisions-and-mapping.md` 的 1.4.4「未实施」、`05-phase-1.4.4-plan.md` 的 `sheet-gesture.ts` 引用与失效 R4、`07-phase-1.4.4-report.md` 的死 CSS 描述。

### 3.3 B 类：1.4.5 / 1.4.7（已排期，不阻塞 1.4 收尾）

- **1.4.5**：`color-scheme: light dark` + 暗色 `theme-color`；统计页迁到 `.cl-*` 设计系统；「降低透明度」开关 UI；停用分类恢复；`BottomSheet` emit 命名（`open` vs `update:modelValue`）与分层倒置（`views/ledger-summary.ts`、`views/record-save.ts`、`components/keyboard-viewport.ts`）。
- **1.4.6**：设置页迁移 + 状态/无障碍补齐。
- **1.4.7**：清空 `base.css` 旧规则（含 35 条死规则）、删除 `.cl-app--bare`/`.cl-page--bare`、19 个零引用 token、typography 11 个未用类、4 条同值深色声明；设置页危险色 `#a45c4f` → `var(--cl-danger)`；`--cl-toast-duration` 2000ms 与实际 1800ms 对齐。
- **测试缺口**：未来日期（T4）无单测；建议 1.4.5 补一条 `date > today` 时保存禁用的用例。

### 3.4 C 类：iOS 原生阶段

- 1.4.4b 诊断探针从未在真机运行，PWA standalone 点击失效的根因判读规则未验证（1.4.4a 的结构性修复已被接受）；
- 桌面端 Modal `max-height: 880px` 留白需设计确认；
- 全部 safe-area / 键盘 / 原生 date picker / Dynamic Island 场景，需在真机矩阵中复核。

### 3.5 正面结论

- 组件与 composable **0 孤儿**；生产依赖干净；无 TODO/FIXME/HACK；无 `.only/.skip`；无网络/追踪调用；
- 1.4 期间只新增 2 个 devDependency（`@vue/test-utils`、`happy-dom`），符合「不引 UI 框架、不加生产依赖」约束。

## 4. Git 工作区完整盘点（C1–C3 提交前快照）

> 以下为 2026-12-14 C1–C3 提交前的历史快照；提交后的最终状态见 §13.1。

### 4.1 基线（提交前实测）

```text
分支：main
HEAD：5bef907 feat(styles): 接入 Phase 1.4 Design Tokens
origin/main：落后 HEAD 1 个提交（origin/main...HEAD = 0 / 1）
暂存区：空（git diff --cached 无输出）
冲突：无（git diff --name-only --diff-filter=U 为空）
stash：无
```

### 4.2 工作区构成（C1–C3 提交前）

| 分组 | 文件数 | 体积 | 性质 | 建议 |
|---|---|---|---|---|
| 已跟踪修改 | 14 | +756 / −328 | package、App、domain/date、main、base/tokens、3 个 view、record-save、3 个测试 | ✅ 随代码提交 |
| `src/` 新文件 | 18 | 约 87 KB | 10 个 Vue/TS 组件 + 2 个 composable + 4 个样式 + ledger-summary + keyboard-viewport | ✅ 入库 |
| `tests/unit/` 新文件 | 10 | 约 64 KB | 组件/契约/纯函数测试 | ✅ 入库 |
| `design/phase-1.3` 非截图 | 14 | 约 0.73 MB | 设计定稿 md/html/tokens.css | ✅ 入库（文档） |
| `design/phase-1.4` 非截图 | 15 | 约 0.25 MB | 1.4.1–1.4.4d 报告 + 本报告 + 真机清单 | ✅ 入库（文档） |
| `design/ios` | 1 | 约 75 KB | iOS 前置评估 | ✅ 入库（文档） |
| `design/**/screens` | **93 张 PNG** | **15.40 MB** | 阶段验收截图 | ❌ 默认不入库（可选精选 15 张） |
| `diagnostics/phase-1.4.4b` | 3 | 32 KB | 一次性真机探针 + 注入脚本 + README | ❌ 建议不入库（保留工作区） |
| **合计未跟踪** | **154** | **约 16.6 MB** | 其中非图片 61 个 / 约 1.2 MB | — |

### 4.3 卫生检查

| 项 | 结论 |
|---|---|
| `.env` / 密钥 / 证书 / keystore | ✅ 无 |
| 数据库 / 备份 / 日志 / 个人账目 | ✅ 无（`.gitignore` 覆盖 `.memsearch/`、`dist/`、`backups/`、`*.db` 等） |
| 临时调试 / `debugger` / `.only` / `.skip` | ✅ 无 |
| 生产包 P144B 探针 | ✅ 无（`src`/`public`/`dist`/`index.html`/vite/package 全 0 命中） |
| 网络 / 追踪 / 远程 API | ✅ 无（符合离线优先约束） |
| 本机绝对路径 | ⚠️ 5 处，全部在设计文档；`src/` + `tests/` 为 0 |
| 内网 IP `192.168.2.94` | ⚠️ 2 处，在 1.4.1/1.4.2 报告；风险极低，可入库前替换 |
| `/tmp` 脚本引用 | ⚠️ 16 处，全部在设计文档；均为「脚本不进入仓库」说明 |
| `.gitignore` | ✅ 已覆盖依赖/产物/环境/本地数据/编辑器；`design/` 与 `diagnostics/` 目前不忽略（需主动选择） |

## 5. 最终提交方案（C1–C3，已执行）

> **执行结果**：C1–C3 已于 2026-12-14 提交，SHAs 与实际文件数见 §13.1；本节保留拆分依据、精确 add 命令与验证要求，供复核。

### 5.1 分组原则与依赖

本轮按执行指令把原 C1–C5 合并为 **3 个提交**：

| 提交 | 内容 | 依赖 |
|---|---|---|
| **C1** | 测试依赖与环境（`package.json` / `package-lock.json`） | 无 |
| **C2** | Phase 1.4 全部生产代码、组件、业务逻辑与测试（40 个文件） | 依赖 C1 的 `@vue/test-utils` / `happy-dom` |
| **C3** | Phase 1.3/1.4 设计文档 + iOS 前置评估（30 个文档，不含截图） | 无 |

把 1.4.2 / 1.4.3 / 1.4.4 合并到 C2 的原因：

- `base.css`、`App.vue`、`tokens.css` 三个文件天然跨阶段混合，文件级 `git add` 无法按阶段切开；
- 账本页依赖壳的月份上下文（`useHeaderMonth` + `provideHeaderMonth`），记账 Modal 依赖账本页的 `<RouterView />` 挂载点，拆开会得到半新半旧的不可用界面；
- `shell-contract.test.ts` 同时读取 1.4.2 / 1.4.3 / 1.4.4 产物，只能随最后一个代码提交入库；
- 合并后 **C1 之后是 HEAD 状态（可构建、可测试），C2 之后是完整 1.4 状态（179 例全绿），C3 只加文档**——每个提交都可独立构建，无中间态。

> 三个提交建议在本地连续完成，**最后一次性 `git push`**（push 会触发 GitHub Pages 部署，需单独授权）。

### 5.2 C1 — 测试依赖及环境配置

| 项 | 内容 |
|---|---|
| 目标 | 锁定组件测试栈，保证 CI `npm ci` 可复现 |
| 精确 add | `git add package.json package-lock.json` |
| 文件清单 | `package.json`、`package-lock.json` |
| 验证 | 在临时干净检出上 `npm ci && npm test`（该提交只影响依赖，不改应用行为） |
| 提交信息 | `chore(deps): 引入组件测试依赖 @vue/test-utils 与 happy-dom` |

### 5.3 C2 — Phase 1.4 全部生产代码、组件和测试

| 项 | 内容 |
|---|---|
| 目标 | 一次性交付 1.4.2 外壳 + 1.4.3 账本 + 1.4.4a–d 记账 Modal（含 A1/A2 修复） |
| 文件数 | **40**：12 个已跟踪修改（不含 package）+ 18 个新源码 + 10 个新测试 |
| 精确 add（推荐显式列举） | 见下方命令 |
| 验证 | `npm test`（18 文件 / **179 例**）→ `npx vue-tsc -b`（0）→ `npm run build`（CSS 50.90 kB / gzip 9.65；JS 251.77 kB / gzip 90.26）→ `grep -ril 'p144b' src public dist index.html` 为空 |
| 提交信息 | `feat(ui): 完成 Phase 1.4.2–1.4.4d 外壳、账本与记账 Modal 重构` |

```bash
git add \
  src/App.vue src/main.ts src/domain/date.ts \
  src/styles/base.css src/styles/tokens.css \
  src/styles/reset.css src/styles/typography.css src/styles/layout.css src/styles/components.css \
  src/components/AppTopBar.vue src/components/AppTabBar.vue src/components/MonthStepper.vue \
  src/components/HeroCard.vue src/components/DayGroup.vue src/components/TransactionRow.vue \
  src/components/BottomSheet.vue src/components/RecordSheet.vue \
  src/components/RecordFormFields.vue src/components/NumberPad.vue src/components/keyboard-viewport.ts \
  src/composables/useHeaderMonth.ts src/composables/useVisualViewport.ts \
  src/views/ledger-summary.ts src/views/LedgerView.vue src/views/RecordView.vue \
  src/views/StatisticsView.vue src/views/record-save.ts \
  tests/unit/date.test.ts tests/unit/record-save.test.ts tests/unit/tokens.test.ts \
  tests/unit/app-tab-bar.test.ts tests/unit/bottom-sheet.test.ts \
  tests/unit/keyboard-viewport.test.ts tests/unit/ledger-components.test.ts \
  tests/unit/ledger-contract.test.ts tests/unit/ledger-summary.test.ts \
  tests/unit/month-stepper.test.ts tests/unit/record-modal.test.ts \
  tests/unit/record-sheet.test.ts tests/unit/shell-contract.test.ts
```

> 共 40 个文件；其中 12 个 `M`：`App.vue`、`main.ts`、`domain/date.ts`、`base.css`、`tokens.css`、`LedgerView.vue`、`RecordView.vue`、`StatisticsView.vue`、`record-save.ts`、`date.test.ts`、`record-save.test.ts`、`tokens.test.ts`。**不包含** `package.json` / `package-lock.json`（C1）。

### 5.4 C3 — Phase 1.3/1.4 设计文档及 iOS 前置评估

| 项 | 内容 |
|---|---|
| 目标 | 设计决策、阶段报告、真机清单与 iOS 评估入库，供 1.4.5+ 与 iOS POC 追溯 |
| 文件数 | **30**：Phase 1.3 非截图 14 + Phase 1.4 15 + `design/ios` 1 |
| 精确 add | 见下方命令 |
| 验证 | `git diff --cached --name-only` 应恰好 30 个文档、**0 个 `.png`**、0 个 `diagnostics/`；`npm test` 不受影响 |
| 提交信息 | `docs(design): 收录 Phase 1.3/1.4 设计报告与 iOS 前置评估` |

```bash
git add \
  design/phase-1.3/*.md design/phase-1.3/*.html design/phase-1.3/tokens.css \
  design/phase-1.4/*.md \
  design/ios/00-ios-readiness-assessment.md
```

> 不要执行 `git add design/phase-1.3 design/phase-1.4 design/ios` 目录级命令——会把 93 张 PNG 一起 stage。

### 5.5 明确不入库

| 文件/目录 | 数量/体积 | 处理 |
|---|---|---|
| `design/**/screens/*.png` | 93 张 / 15.40 MB | 保留工作区；如需视觉证据，可另选 15 张 / 约 2.55 MB |
| `diagnostics/phase-1.4.4b/**` | 3 个 / 32 KB | 保留工作区；一次性探针，含本机路径与 Wi-Fi 流程 |
| `dist/`、`node_modules/`、`.vite/`、`.memsearch/`、`.DS_Store` | — | 已被 `.gitignore` 忽略 |

### 5.6 提交前检查与回滚

1. 冻结工作区：确认没有其它会话/进程写入，重跑 `git status --porcelain=v1 -uall`，核对为 **14 M + 154 ??**；
2. 按 C1 → C2 → C3 顺序提交；每个提交前执行 `git diff --cached --check`，并确认暂存区没有 `.png` / `diagnostics/`；
3. C2 提交前必须运行完整四件套：`npm test`（179）、`npx vue-tsc -b`、`npm run build`、`git diff --check`；
4. 三个提交完成后：`git log --oneline -3`、`git status`；`git push` 需**单独授权**，push 会触发 GitHub Pages 部署；
5. 回滚：按 C3 → C2 → C1 逆序 `git revert`；本次不涉及 Schema / 备份格式 / 数据迁移，无数据回滚风险。

## 6. 状态与后续

- C1–C3 已提交；本轮没有执行 `git add` / `git commit` / `git push` / deploy，3 份文档修改待授权提交；
- A1/A2 已修复并进入 C2；A5 文档回填已完成；A3 真机验收推迟到正式部署后（§14），A4 目录去留已按约定保留；
- 1.4 关闭条件见 §13.4，正式部署后验收清单见 §14，iOS POC 启动条件见 §8。

## 7. iOS 开发前置条件评估（摘要）

完整评估见 [design/ios/00-ios-readiness-assessment.md](../ios/00-ios-readiness-assessment.md)（含数据层接口草案、三条路线比较、13 项 POC 验收、12 项风险、6 个决策点）。以下为收尾结论；提前准备与正式开发前置条件见该文档 §0.3。

### 7.1 现状结论

| 维度 | 结论 | 证据 |
|---|---|---|
| Go 后端 / 网络 API | **不存在**：无 `*.go`/`go.mod`/`Dockerfile`/`*.sql`，`src/` 无 `fetch`/axios/XHR/WS；运行期依赖仅 dexie/vue/vue-router | `package.json:13-17`、全仓 grep |
| 领域逻辑 | **可移植**：money/date 纯函数；唯一平台依赖是 `src/domain/id.ts:12-31` 的 Web Crypto | `src/domain/*` |
| 数据层 | **可抽象但未抽象**：`ledgerRepository` 是对象字面量（8 方法 / 11 调用点 / 4 视图）；`backup.ts` 绕过仓储直接握 `db` | `src/repositories/ledger.ts:5-23`、`src/services/backup.ts:139,146-152,165-166` |
| 备份 / 恢复 | **可直接复用校验**：JSON + `schemaVersion:1` + 逐字段/跨表校验 + 单事务全量替换；缺口是导出非原子、无 checksum、无合并导入 | `src/services/backup.ts:86-157` |
| PWA 离线 | **Web 形态完整**：prompt 注册、navigateFallback、11 项 precache；但 `base=/caelum-ledger/` 与 SW 不能直接迁入原生壳 | `vite.config.ts:5,9-23` |
| iCloud 同步 | **可同步、不可共享**：UUID 主键/整数分/本地日期友好；但硬删除无 tombstone、`updatedAt` 无索引、Category 无时间戳、无账本/成员/权限/变更日志 | `src/domain/types.ts:2-20`、`src/repositories/ledger.ts:16` |

### 7.2 三条路线比较（估算，需 POC 验证）

| 维度 | A：Swift + WKWebView | B：Capacitor | C：纯 SwiftUI 重写 |
|---|---|---|---|
| 复用现有 Vue3+Dexie | **约 95–100%**（UI/领域/仓储保留，加 200–400 行胶水） | 约 95–100%（插件代替手写 Swift） | 约 0–5%（只能复用设计 token 与规则文档） |
| 工作量（1 人，估） | POC 1–2 周；v1 3–5 周 | POC 1 周；v1 2–4 周 | 3–6 个月 |
| 包体积（估） | 3–6 MB（Web 资源仅约 0.4 MB，WebKit 为系统框架） | 4–8 MB（含 Capacitor 运行时） | 2–4 MB |
| 离线能力 | 完整（资源内置） | 完整 | 完整且最可控 |
| iCloud 接入 | 高难度（数据在 IndexedDB，原生读不到） | 高难度（同 A） | 低（SwiftData + CloudKit / CKShare） |
| 主要风险 | App Store 4.2 纯 Web 包装；WKWebView 存储生命周期；WebKit 交互差异 | 框架版本/插件质量；仍受 4.2 约束 | 重写周期最长；双端维护 |
| 推荐 | **v1 首选**；同步版演进为 A+（壳 + 原生数据层桥） | A 的等价替代（团队更偏 JS 时） | **长期选项**，先迁数据层与测试向量再迁 UI |

### 7.3 POC 前置条件（Gate）

1. **冻结 1.4 基线**：完成本报告 §5 的提交并打 tag；当前工作区不能作为 POC 基线；
2. **环境**：macOS + Xcode、Apple Developer Program、Bundle ID/签名、至少 1 台 iOS 18+ 真机；
3. **构建**：POC 工程独立于本仓库（不污染 main）；Web 侧只允许 base/壳适配，不改 schema；
4. **决定性 POC 项**：P-1 WKWebView 内 IndexedDB 持久化（强杀 10 次）、P-5 `crypto` 可用性、P-9 WebKit 存储生命周期；P-6/P-8 验证 `<dialog>` 与键盘；
5. **数据迁移**：PWA 导出 JSON → POC 首启导入 → CSV 对账（条数/金额/日期）；导入必须复用 `validateBackup` 等价校验，失败不写库；
6. **iCloud 策略**：v1 只做 iCloud Drive 备份（文件导入导出），**不同步**；家庭共享/CloudKit 单独立项，需先补 tombstone/op-log/ledgerId/成员权限模型，并正式修订 `AGENTS.md` 的「不加云同步」约束。

## 8. 是否满足进入 iOS POC 的条件

**有条件满足**：

| 条件 | 状态 |
|---|---|
| Web 基线可复现（代码/测试全绿、已提交） | ✅ C1–C3 已提交，HEAD `18807f3`；179 例、tsc 0、build 通过 |
| 1.4 真机验收完成 | ❌ **仅 PWA 环境级 PASS**；T1–T9 0/9、Safari 0/9、离线 0/9；统一推迟到正式部署后执行（§14） |
| A1/A2 小修关闭 | ✅ 已修复（共享错误样式 + 契约测试重写；179 例全绿） |
| 工作区冻结 / tag | ⚠️ C1–C3 已提交，但本轮文档未提交、**tag 未创建** |
| iOS 工具链与账号 | ❓ 未知（Xcode、开发者账号、真机未确认） |
| 数据迁移路径 | ✅ 备份 JSON + 校验规则已存在，POC 可直接验证 |

**结论**：**技术调研与独立 POC 方案设计可提前进行，正式立项仍需等待**。正式开发前需确认：Phase 1.4 基线稳定（正式部署后真机验收完成）、现有 PWA 主要业务功能通过真机验收、Xcode 与 Apple Developer 环境可用、iPhone 真机测试条件具备。在此之前只做 Swift + WKWebView 独立壳的调研与方案设计，不进入数据层改造、CloudKit 家庭共享或本仓库代码改动。

## 9. 实现改动清单（A1/A2，已随 C2 提交）

| 文件 | 动作 |
|---|---|
| `src/styles/components.css` | A1：新增全局 `.cl-form-error` 共享样式（danger 色 / footnote 字阶 / line-height） |
| `src/components/RecordFormFields.vue` | A1：移除 scoped 内的重复 `.cl-form-error` 定义，表单错误改用全局类 |
| `tests/unit/record-modal.test.ts` | A1：新增共享错误样式契约测试（+1 例） |
| `tests/unit/record-sheet.test.ts` | A1：新增删除失败保留确认态并渲染 `.cl-form-error` 的测试（+1 例） |
| `tests/unit/ledger-contract.test.ts` | A2：移除 4 个已废弃选择器断言；新增「记账已迁到 Modal + cl-* 组件」契约（+1 例） |
| `tests/unit/tokens.test.ts` | A2：从 REQUIRED_TOKENS 移除 2 个零引用 token |
| `design/phase-1.4/13-phase-1.4-final-closure-report.md` | 新增并更新（本报告） |
| `design/phase-1.4/14-phase-1.4.4d-iphone-acceptance-checklist.md` | 新增（T1–T9 独立人工验收清单） |
| `design/ios/00-ios-readiness-assessment.md` | 新增（iOS 前置评估） |
| `design/phase-1.4/00-decisions-and-mapping.md` | 回填 1.4.4 完成状态 + 收尾注记 |
| `design/phase-1.4/05-phase-1.4.4-plan.md` | 移除不存在的 `sheet-gesture.ts`；R4 标记失效；提交方案指向本报告 |
| `design/phase-1.4/07-phase-1.4.4-report.md` | 修正 base.css 死规则描述 |

> 未改：`package.json` / `package-lock.json`（仅原有依赖改动）、`vite.config.ts`、Dexie schema、备份格式、PWA 配置、路由结构。`git diff --check` 通过。

## 10. 需要你拍板 / 授权的事项

| # | 事项 | 当前状态 / 建议 |
|---|---|---|
| 1 | 本轮文档更新是否提交 | **未提交**；待人工审核后授权 `git add/commit`（只涉及 3 份设计文档） |
| 2 | C1–C3 是否推送 / 部署 | **未推送、未部署**；push 会触发 GitHub Pages，需单独授权 |
| 3 | T1–T9 + Safari + 离线验收 | **推迟到正式部署后**执行（§14）；本轮不搭本地 HTTPS、不用局域网替代 |
| 4 | 打 tag / 正式冻结 | 待正式部署后验收通过、FAIL 修复重验完成、文档提交后授权（tag 属发布动作） |
| 5 | 93 张截图 / `diagnostics/` | 维持不入库（C1–C3 已按此执行） |
| 6 | iOS POC | **技术调研 / 方案设计可提前**；正式立项条件见 §8 与 iOS 文档 §0.3 |

## 11. 状态标记

| 分类 | 状态 |
|---|---|
| 1.4.4d 代码/自动化 | ✅ **179 例**、tsc 0、build 通过、Headless 78/78 |
| A1/A2 修复 | ✅ 已修复并补回归测试（+3 例） |
| 1.4.4d 真机 | ⚠️ PWA 环境级 PASS；T1–T9 **0/9**、Safari **0/9**、失败 0 |
| Phase 1.4 遗留审计 | ✅ 9 类已审计并分级（A1/A2/A5 已关闭） |
| Git 工作区 | ✅ C1–C3 已提交；HEAD `18807f3`；暂存区空；仅 96 个约定不入库文件 + 本轮文档更新 |
| 提交拆分方案 | ✅ C1–C3 **已执行**（2 / 40 / 30 文件） |
| iOS 前置评估 | ✅ 已完成并入库；启动盘点见 §0.2/§8 |
| 真机验收策略 | ✅ 已调整为**正式部署后统一执行**（不搭本地 HTTPS / 不用局域网，见 §14） |
| 提交 / 推送 / 发布 | ✅ 本地提交 C1–C3；❌ 未推送、未发布 |

## 12. 复现命令

```bash
# 门禁
npm test
npx vue-tsc -b
npm run build
git diff --check

# 工作区盘点
git status --porcelain=v1 -uall
git diff --stat
git diff --cached --stat

# 生产包探针检查
grep -ril 'p144b' src public dist index.html || echo 'none'
```

## 13. 2026-12-14 真机状态盘点（最新）

### 13.1 Git 基线

| 项 | 值 |
|---|---|
| HEAD | `18807f3`（`docs: finalize phase 1.4 design and iOS readiness`） |
| C1 | `cb0300e` `chore: add component test dependencies`，2 文件 |
| C2 | `bf6e1a5` `feat: complete phase 1.4 ledger modal experience`，40 文件 |
| C3 | `18807f3` `docs: finalize phase 1.4 design and iOS readiness`，30 文件 |
| 领先 `origin/main` | **4 个提交** |
| 暂存区 | 空 |
| 未入库 | 93 张截图 + `diagnostics/` 3 个文件（按计划保留） |
| 本轮文档更新 | `13` / `14` / `design/ios/00` 三份文档修改，**未提交** |
| 推送 / 发布 | 未推送、未打 tag、未部署 |

### 13.2 Phase 1.4 完成度

| 维度 | 状态 |
|---|---|
| 代码实现（1.4.1–1.4.4d） | **100%**：C1–C3 已提交 |
| 自动化门禁 | **100%**：179 例、tsc 0、build 通过、无 P144B |
| 真机逐项验收 | **0/9**（PWA）+ **0/9**（Safari）+ **0/9**（离线 O1–O9）；仅 PWA 环境级可用性 1 项 PASS |
| 失败项 / 需要重新验证 | 0 / 0 |
| 正式关闭 | ❌ **未满足**（缺少正式部署后的 T1–T9、O1–O9 逐项签字与部署版本核对） |

### 13.3 T1–T9 状态汇总

| 范围 | PASS | PENDING | FAIL | RE-VERIFY |
|---|---:|---:|---:|---:|
| PWA Standalone（iPhone 桌面） | 0 | 9 | 0 | 0 |
| Safari | 0 | 9 | 0 | 0 |
| 离线专项 O1–O9 | 0 | 9 | 0 | 0 |
| 环境级可用性（P0，不计入 T1–T9） | 1 | 0 | 0 | 0 |

> 用户确认“PWA 可正常使用、主要点击问题已解决”，因此 P0 记 PASS；但未提供 T1–T9 的逐项操作结果，且部署提交与构建 hash 未核对（C1–C3 未 push），T1–T9 一律 PENDING。
> 离线专项 O1–O9 未在正式 HTTPS 环境验证，全部 PENDING；执行时点与判定纪律见 §14。

### 13.4 是否具备正式冻结条件

**不具备。** 需要同时满足：

1. 完成正式部署：获得授权 `git push` → GitHub Actions 构建 → GitHub Pages 上线（push 会触发部署，需单独授权）；
2. T1–T9 在 PWA Standalone 逐项 PASS（部署后执行）；
3. 离线专项 O1–O9 PASS（正式 HTTPS 缓存后按 §14.4 纪律执行）；
4. Safari 的 T1–T9 完成，或由负责人明确书面豁免；
5. 核对部署提交与实际加载的 `index-*.js` / `index-*.css` / SW 版本一致；
6. 本轮文档更新提交；
7. 创建冻结 tag（tag 属发布动作，需单独授权）。

### 13.5 是否具备启动 iOS POC 条件

**技术准备可提前，正式立项暂不启动。** 已具备：C1–C3 代码基线、179 例门禁、领域逻辑可移植、备份校验可复用、无 Go 后端/网络依赖。可提前进行：Swift + WKWebView 技术调研、Xcode 工程结构设计、独立 POC 工程方案、IndexedDB 持久化与备份策略研究、WKWebView 与 Vue3 集成方案（详见 [00-ios-readiness-assessment.md](../ios/00-ios-readiness-assessment.md) §0.3）。正式开发前需确认：Phase 1.4 基线稳定、现有 PWA 主要业务功能通过真机验收、Xcode 与 Apple Developer 环境可用、iPhone 真机测试条件具备。第一阶段仍以 Swift + WKWebView 独立壳为目标，不同时开展 CloudKit 家庭共享与原生数据层改造。

### 13.6 下一步具体任务

1. **文档收尾（本轮）**：完成 `13` / `14` / `design/ios/00` 三份文档的状态与计划调整，确保口径一致。
2. **人工审核**：确认验收策略、PENDING 判定与部署后验收清单。
3. **授权文档提交**：仅提交 3 份设计文档（不含代码、截图、diagnostics）。
4. **授权 Push**：`git push` 会触发 GitHub Actions 与 GitHub Pages 部署，需单独授权。
5. **CI 部署**：确认 Actions 成功、Pages 上线，记录部署提交 SHA 与线上资源 hash。
6. **iPhone 真机验收**：按 §14 执行，PWA Standalone 优先，Safari 独立记录；离线项遵守 §14.4 纪律。
7. **修复与重验**：FAIL 项修复后重新部署并重新验收，不以本地结果代替。
8. **最终判断**：T1–T9 + 离线 + Safari 结论齐全后，再决定是否正式关闭 Phase 1.4。
9. **冻结**：通过后授权打 tag（发布动作，单独授权）。

> 本轮到此停止，等待人工审核与后续授权；不执行任何 Git 写操作。

### 13.7 验收策略调整（2026-12-14 决策）

1. 不搭建 Mac 本地 HTTPS 服务；
2. 不使用局域网 HTTP 地址验证离线能力；
3. 不为测试提前修改 PWA 配置（`base`、SW、manifest 均不动）；
4. 不把 Headless / Chromium 结果记为 iPhone 真机通过；
5. T1–T9 验收标准不降低，未实际验证项保持 PENDING；
6. 离线冷启动、离线刷新、离线增删改、SW 缓存等统一在正式部署后验收；
7. 正式部署完成后，再提醒用户按 §14 执行逐项验收。

## 14. 正式部署后必须完成的 iPhone 验收

> **触发条件**：本轮 3 份文档提交、获得授权 `git push`、GitHub Actions 部署成功、GitHub Pages 提供正式 HTTPS 地址之后。
> **本轮边界**：不搭建 Mac 本地 HTTPS、不使用局域网 HTTP 做离线验证、不为测试修改 PWA 配置；离线能力只认正式 HTTPS 部署后的结果。Headless / Chromium 结果不计入真机 PASS。
> **记录要求**：每项记录 PASS / FAIL / PENDING、设备型号与 iOS 版本、测试环境（Safari / PWA）、实际部署版本、失败现象与截图、是否需要修复和重新验收。

### 14.1 A. PWA Standalone（优先）

| # | 检查项 | 通过标准 | 对应 T/S/O | 状态 |
|---|---|---|---|---|
| A1 | 实际运行版本与部署提交一致 | 记录部署提交 SHA；页面资源 hash / SW 缓存版本与本次部署对应 | 前置 | PENDING |
| A2 | Service Worker 成功注册并激活 | SW 已注册且为 activated，scope 为 `/caelum-ledger/` | O1 | PENDING |
| A3 | 资源缓存完整 | precache 资源全部命中；断网后无资源加载错误 | O2 | PENDING |
| A4 | 飞行模式冷启动 | **彻底关闭** PWA 后，飞行模式下从主屏幕冷启动成功，账本可打开 | O3 / S5 | PENDING |
| A5 | 飞行模式刷新 | 飞行模式下刷新页面仍可正常加载 | O4 | PENDING |
| A6 | 离线新增账单 | 飞行模式新增并保存；彻底关闭重开后仍在 | O5 / T9 | PENDING |
| A7 | 离线编辑账单 | 飞行模式编辑并保存；彻底关闭重开后仍生效 | O6 / T9 | PENDING |
| A8 | 离线删除账单 | 飞行模式删除并确认；彻底关闭重开后仍为已删除 | O7 / T9 | PENDING |
| A9 | 恢复网络后数据保留 | 关闭飞行模式后数据不丢、不重复、无回滚 | O8 | PENDING |
| A10 | 备份导出与恢复 | 导出 JSON 可成功恢复，条数/金额/日期一致 | O9 | PENDING |
| A11 | 日期选择器 / 软键盘 / 分类滚动 / 删除确认 / 系统返回 | 与 T1–T9、S2 的通过标准一致 | T1–T8 / S2 | PENDING |
| A12 | 浅色与深色模式 | 日期值、标签、Modal、picker 在两种模式下均正常 | S1 | PENDING |

> 顺序建议：A1 → A2/A3 → T1–T9 → A4–A10 → A11/A12。离线项必须在 A2/A3 确认缓存完成后执行；**A1 未核对前，不把任何结果当作本次部署的验收结论**。

### 14.2 B. Safari

按 [14-phase-1.4.4d-iphone-acceptance-checklist.md](14-phase-1.4.4d-iphone-acceptance-checklist.md) §1 的 T1–T9 逐项验收，**独立记录**，不与 PWA Standalone 合并。Safari 只代表浏览器标签页环境，不代表桌面 PWA；反之亦然。

### 14.3 C. 验收记录

每一项必须记录：

| 字段 | 要求 |
|---|---|
| 状态 | PASS / FAIL / PENDING |
| 设备及 iOS 版本 | 型号 + iOS 版本 |
| 测试环境 | Safari / PWA Standalone |
| 实际部署版本 | 部署提交 SHA + 线上资源 hash（部署后核对） |
| 失败现象及截图 | FAIL 必填；截图/录屏路径 |
| 修复与重验 | 是否需要修复、修复后是否重新验收 |

### 14.4 特别判定纪律

1. **离线验收必须在正式 HTTPS 地址完成首次成功加载与缓存之后进行**；先断网再打开不算，不能把「已有页面仍显示」误判为离线冷启动成功。
2. **离线冷启动必须彻底关闭 PWA**（多任务界面上滑杀掉），再开启飞行模式，从主屏幕图标启动。
3. PWA 与 Safari 的结论**分别记录、互不折算**；PWA 环境级可用不等于 T1–T9 通过。
4. 任何 FAIL 项修复后必须**重新部署并重新验收**，不得以本地构建结果代替。
5. 全部 T1–T9、O1–O9 与 Safari 结论齐全后，才进入 Phase 1.4 关闭评审。
