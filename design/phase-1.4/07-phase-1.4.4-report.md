# Phase 1.4.4 交付报告 — 记账 Sheet 化（S1–S7）

> 依据：[05-phase-1.4.4-plan.md](05-phase-1.4.4-plan.md) §6 的 S1–S7 与 §14 最终决策（P1 / P2 / P3）。
> 日期：2026-12-14　·　基线：HEAD 5bef907（Phase 1.4 Tokens，未推送）
> 范围：把全屏记账页改成底部 Sheet + 嵌套 overlay 路由；不改 IndexedDB Schema / 备份格式 / 金额精度 / 路由结构（仅 /record 改为嵌套 overlay）；不做 1.4.7 全局 CSS 清理。

## 1. 一句话结论

S1–S7 全部完成：记账改为「账本页常驻 + /record overlay Sheet」，新建 / 编辑 / 同一 Sheet 内删除确认 / 放弃草稿 / 三路关闭 / 键盘联动全部落地；18 个测试文件 **163 例全绿**、vue-tsc 0 error、build 通过；headless（模拟）**160/160 项检查通过、0 控制台错误**。唯一未完成项是**真机验收**（本阶段不可用 headless 代替）。

## 2. 实施结果（S0–S7）

| 步骤 | 内容 | 落地文件 | 结果 |
|---|---|---|---|
| S0 | 基线与分支确认 | — | 基线 15 文件 / 131 例绿、vue-tsc 0、build 通过；本轮未建新分支、未提交 |
| S1 | 纯函数 | `src/components/sheet-gesture.ts`（30 行）、`src/components/keyboard-viewport.ts`（25 行） | `sheet-gesture.test.ts` 4 例、`keyboard-viewport.test.ts` 4 例绿（位移 ≥96 关；24–95 需速度 ≥0.5px/ms；<24 回弹；键盘阈值 100，offsetTop 参与计算） |
| S2 | BottomSheet 增强 | `src/components/BottomSheet.vue`（466 行，原 ~300） | 退场动画（closing → --cl-dur-view 320ms → close，减少动效为 0）、busy 拦截、initialFocus、抓手/头部拖拽关闭、#actions 插槽、键盘 inset（--cl-sheet-kb）；`bottom-sheet.test.ts` 7 → 12 例绿 |
| S3 | 路由 overlay + 壳 | `src/main.ts`、`src/App.vue`、`src/views/LedgerView.vue`（RouterView 挂载点）、`shell-contract.test.ts` | `/` 的子路由 `record`（路径不变，meta.overlay），旧扁平路由删除；isBare 用 meta.overlay，三处 v-if 隐藏顶栏 / 渐隐 / TabBar；深链 /record 与 /record?id= 直达 |
| S4 | 表单与键区组件 | `RecordFormFields.vue`（266 行）、`NumberPad.vue`（74 行） | 分段、金额显示、分类网格（含停用分类占位）、日期/备注（17px 防缩放）、3×4 键区每键 48 高（≥44） |
| S5 | RecordSheet 状态机 | `src/components/RecordSheet.vue`（519 行）、`src/views/RecordView.vue`（223 → 19 行薄壳）、`src/composables/useVisualViewport.ts`（55 行） | 新建/编辑同源；复用 saveRecord / deleteRecord / money 纯函数；加载态、错误态、保存/删除中、删除确认态、放弃草稿、键盘态全覆盖；`record-sheet.test.ts` 14 例绿 |
| S6 | 账本页收尾 + 删除迁移 | `LedgerView.vue`、`TransactionRow.vue`、`src/views/record-save.ts`、`components.css` | 行内删除全部移除（0 个 .cl-row-delete）；新增 deleteRecord(id, effects) 流程函数（成功才导航，失败留在 Sheet）；route watch 从 /record 回 / 重载；`ledger-components` / `ledger-contract` 断言改为新契约 |
| S7 | 键盘联动 + 实测 | `useVisualViewport` 接入 RecordSheet；CDP 脚本 | visualViewport rAF 节流 → keyboardInset；键盘开时键区 v-show 收起、保存条仍可见、Sheet 贴键盘上沿；headless 160/160 通过（详见 §5） |

**生产代码规模**：新增 6 个文件（RecordSheet / RecordFormFields / NumberPad / sheet-gesture / keyboard-viewport / useVisualViewport），改动 7 个（BottomSheet、RecordView、LedgerView、TransactionRow、App、main、record-save、components.css）；`RecordView` 从 223 行降到 19 行。

## 3. 组件与交互架构

组件树（/ 路由）：

```
App.vue
└─ LedgerView.vue                 ← 常驻，不再卸载
   ├─ HeroCard / DayGroup / TransactionRow（行内无删除，只有 @edit）
   ├─ <p class="ledger-toast">已保存</p>
   └─ <RouterView />              ← /record 子路由
        └─ RecordView.vue         ← 薄壳：onBeforeRouteLeave + <RecordSheet>
             └─ RecordSheet.vue   ← 状态机（open/mode/…）
                  └─ BottomSheet.vue（原生 <dialog>，top-layer）
                       ├─ RecordFormFields.vue
                       ├─ NumberPad.vue
                       └─ footer：保存按钮 / 删除确认 / 放弃条
```

**RecordSheet 状态机**（单一 dialog，不新建第二个 Sheet）：

| 状态 | 触发 | 表现 | 出口 |
|---|---|---|---|
| edit（新建） | FAB / 空态「记一笔」→ /record | 标题「记一笔」、支出 + 首个分类 + 今天、金额空、保存禁用 | 保存 / 取消 / Esc / 拖拽 / 返回 |
| edit（编辑） | 点行 → /record?id= | 标题「编辑账单」，回填 type/amount/category/date/note，头部 44×44「删除」 | 保存修改 / 删除 / 关闭 |
| delete-confirm | 编辑态点「删除」 | 同一 dialog 内切换：标题「删除账单」、金额/分类/日期摘要、「删除后无法恢复。」、焦点「取消」 | 取消 → 回 edit（草稿不丢）/ 确认 → remove → 关闭回 / |
| discard | 有改动时关闭（取消 / Esc / 拖拽 / 返回） | footer 内 44 高「放弃这笔记录？」inline bar（不是嵌套 Sheet） | 继续编辑 / 放弃（关闭且不保存） |
| closed | 退场动画结束 | emit closed → 若当前路由仍是 meta.overlay 才 push 目标 | 目标：/ 或 /?saved=1 |

**关闭路径矩阵**：取消 / Esc / 抓手下滑 / 遮罩（form 不关）/ 系统返回（onBeforeRouteLeave → canLeaveRoute）；busy（保存中、删除中）时全部失效；有草稿时先出放弃条；保存/删除成功由 pendingNav + closed 统一导航，避免退场动画中路由切换闪烁。

**数据流**：RecordSheet → saveRecord / deleteRecord（views/record-save.ts 纯流程）→ ledgerRepository（Dexie，未改 Schema）→ 关闭 → LedgerView route watch 重载当前月 + ?saved=1 的 1.8s Toast（沿用 1.4.3 的 .ledger-toast，未引入全局 Toast）。

## 4. 测试与构建结果

### 4.1 全量门禁（最终一次）

| 命令 | 结果 |
|---|---|
| `npm test` | **18 个文件 / 163 例全绿**（基线 15 / 131） |
| `npx vue-tsc -b` | exit 0 |
| `npm run build` | 通过；CSS 46.58 kB / gzip 8.93，JS 252.21 kB / gzip 90.49，PWA precache 11 entries |

体积对照基线（CSS 39.91 / gzip 8.20；JS 240.18 / gzip 86.63）：**JS gzip +3.86 KB（预算 ≤12）、CSS gzip +0.73 KB（预算 ≤4）**，均在预算内。

### 4.2 用例分布（18 文件）

| 文件 | 例数 | 说明 |
|---|---:|---|
| record-sheet.test.ts | 14 | 新建默认 / 编辑回填 / 编辑保存保 id+createdAt / 保存成功回 / 失败留 Sheet / 保存中拦关闭 / 删除确认态 / 取消保草稿 / 确认删除 / 删除中只删一次 / 未修改取消 / 放弃条三态 / 账单不存在 / 键盘态 |
| bottom-sheet.test.ts | 12 | 原 7 例保留 + busy、initialFocus、closing→closed 一次、减少动效立即关闭、拖拽关闭 |
| shell-contract.test.ts | 20 | 组件清单、嵌套路由契约、meta.overlay + 三处 v-if、RecordSheet 契约（含 0 window.confirm / 行内无删除） |
| sheet-gesture.test.ts / keyboard-viewport.test.ts | 4 + 4 | 纯函数 |
| ledger-components.test.ts | 10 | 原 2 个行内删除用例替换为「行内无删除、点行只发 edit」 |
| record-save.test.ts | 9 | 原 6 + deleteRecord 3（成功 / 失败不导航 / 空 id） |
| ledger-contract.test.ts | 12 | 删除入口与旧流程断言改为 Sheet 契约 |
| 其余 10 文件 | 78 | 保持不变（money 8、backup 18、date 6、ledger 6、tokens 9、github-pages 5…） |

**契约改动只发生在「因行为变更而失效」处**：行内删除 → 无删除；window.confirm → 同一 Sheet 确认态；扁平 /record → 嵌套 overlay。未降低阈值、未删测试。

## 5. headless（模拟）实测明细

环境：Vite dev（/caelum-ledger/）+ headless Chrome 158 + CDP；375/390/393/430 手机档与 1440 桌面档，明/暗主题；脚本 /tmp/verify-p144b.mjs（160 项断言，含真实 IndexedDB 写入）。**以下结论均为模拟，不等同真机。**

### 5.1 Sheet 几何（浅色，注入 safe-top 后）

| 视口 | 面板 top | 面板高 | 宽 | 圆角 | 保存按钮 y | 键区单键 | 抓手 | 横向溢出 |
|---|---:|---:|---:|---:|---|---:|---|---:|
| 375×812（safe 47） | 99 | 713 | 375 | 30px | 718–770 | 106×48 | 36×5 | 0 |
| 390×844（safe 47） | 99 | 745 | 390 | 30px | 750–802 | 111×48 | 36×5 | 0 |
| 390×844（safe 59） | 111 | 733 | 390 | 30px | 750–802 | 111×48 | 36×5 | 0 |
| 393×852（safe 59） | 111 | 741 | 393 | 30px | — | 112×48 | — | 0 |
| 430×932（safe 59） | 111 | 821 | 430 | 30px | — | 113×48 | — | 0 |
| 1440×900（桌面） | 99 | 801 | 680（居中 x=380） | 30px | 806–858 | 208×48 | 36×5 | 0 |

- 顶栏 / TabBar 在 Sheet 打开时全部隐藏、关闭后恢复；`html.cl-sheet-open` 加/移除正确；`.cl-scroll` overflow auto → hidden（滚动锁）。
- 三段结构（390×844）：head y=144 高 44、body y=188 client 330 scroll 492、footer y=518 高 326；滚动 body 至 120 后 head/footer 的 y 完全不变，只有 body scrollTop 变。
- 明暗：浅色面板 rgb(251,250,247)/字 rgb(28,31,26)，深色 rgb(25,28,24)/字 rgb(236,238,232)，暗色遮罩 rgba(0,0,0,0.45)、浅色 rgba(16,22,17,0.32)。
- 材质预算：全页 backdrop-filter **3 处**（品牌胶囊 / 月份胶囊 / TabBar）；Sheet 打开期间 **0 处**（Sheet、遮罩、卡片均无模糊）。

### 5.2 交互端到端（真实 IndexedDB）

- 新建：空态「记一笔」/ 非空 FAB（54×54）→ Sheet 滑入 → 键区输入 1.00 → 保存 → 回 / → Toast「已保存」→ 列表 1 笔；DB amount=100、categoryId=expense-0。
- 编辑：点行 → 回填 → 改备注「地铁通勤」→ 保存修改 → DB note 更新、id 与 createdAt 不变、amount 不变。
- 深链：直接加载 /record?id=… → 编辑态回填正确（等价刷新）。
- 删除：编辑态「删除」→ 同一 Sheet 切确认态（标题「删除账单」、摘要「金额¥1.00 分类餐饮 日期」、警告「删除后无法恢复。」、按钮「取消 / 确认删除」）→ 取消回编辑态 → 再确认 → 回 /、列表 0 笔、DB 0 行。
- 关闭与保护：未改动取消直接关；有改动取消出「继续编辑 / 放弃」，继续不关、放弃关闭且 repo.save 未调用；遮罩点击 form Sheet 不关；Esc 关闭；抓手下滑 150px 关闭。
- 滚动保持：375×667、8 笔记录，.cl-scroll 滚到 260 → 打开 Sheet 期间 260 → 关闭后 260（无跳动）。
- 键盘（mock visualViewport height=400）：dialog 加 cl-sheet--keyboard、--cl-sheet-kb=444px、面板 bottom=400、高 289、键区 display:none、保存按钮仍可见且可关；关闭正常。
- 控制台错误：整个流程 **0**。

## 6. DoD 对照（05 §8）

| # | 验收项 | 状态 | 证据 |
|---|---|---|---|
| 1 | 新建 3 次点击内保存、Sheet 关闭、账本同步、Toast | ✅ | headless §5.2；单测 ④ |
| 2 | 编辑回填、createdAt 不变、updatedAt 更新 | ✅ | headless DB；单测 ③ |
| 3 | 删除只能从编辑态、同一 Sheet 确认态、默认焦点取消、取消不删、删除中不可重复 | ✅（焦点与重复提交为单测） | 单测 ⑦⑨⑩；headless 删除流程 |
| 4 | 列表行内无删除按钮 | ✅ | 单测 + 契约 + headless DOM 扫描 |
| 5 | 关闭路径：取消 / Esc / 抓手下滑 / 系统返回；有改动先放弃 bar；遮罩 form 不关 | ⚠️ 前 4 条已验，「系统返回」待真机 | headless §5.2；单测 ⑪ |
| 6 | 保存中：关闭路径失效、按钮「保存中…」、只写一条 | ✅（单测） | 单测 ⑥（deferred promise） |
| 7 | 键盘：键区收起、保存完整可见、收起恢复、上沿不跳 | ✅（模拟）/ 待真机 | headless 键盘 mock（上沿 111 不变） |
| 8 | 错误：保存失败留 Sheet、金额/日期中文提示、不存在错误卡 | ✅（单测） | 单测 ⑤⑬ + 纯函数 |
| 9 | 材质 3 处、Sheet 0 模糊；新样式 0 硬编码色值 / 0 暗色媒体查询 / 0 !important | ✅ | 全页扫描 + 新文件 grep 0 命中 |
| 10 | 不改 Schema / 备份 / 金额精度；money、backup 测试绿 | ✅ | 未改 db.ts / services；money 8、backup 18 绿 |
| 11 | /record 与 /record?id= 深链、刷新一致、404 还原测试不改仍绿 | ✅ | headless 深链 + github-pages 5 例绿 |
| 12 | npm test / vue-tsc / build 全绿、体积在预算内 | ✅ | 163 例、tsc 0、gzip +3.86 / +0.73 KB |
| 13 | 真机 A/B/C 组复验 | ❌ **未做** | 需 iPhone 12 真机；headless 不能代替 |

## 7. 与 05 方案的差异、风险与遗留

### 7.1 实施差异（均已在此登记，非静默偏离）

1. **不 Teleport**：BottomSheet 的 `<dialog>` 直接渲染在 LedgerView 的 `<RouterView />` 位置。原生 `showModal()` 已进入 top-layer，再 Teleport 只会多一层包裹与新的焦点/卸载边界；实测 top-layer、焦点陷阱、background inert 均正常。
2. **移除 `.cl-app--bare` / `.cl-page--bare` 绑定**（App.vue）：这两个类是为 1.4.3 的「全屏 /record」准备的；/record 变成 overlay 后，它们会给背景账本页加 59px 上 padding 并删掉 page 上下 padding，导致打开 Sheet 时列表内容高度缩短、滚动位置被浏览器钳制（headless 复现：260 → 223）。改为 overlay 时只隐藏导航、不切换布局后，滚动位置 260 → 260 保持。两个 CSS 类规则本身保留，待 1.4.7 统一清理。
3. **CSS 变量名**用 `--cl-sheet-kb`（05 §5.1 原写 `--cl-kb-height`），语义更贴近「Sheet 的键盘 inset」；仅内部变量，无外部契约。
4. **不做 1.4.7 全局 CSS 清理**（用户明确要求）：`base.css` 旧 `.record-*` 规则未删、`ledger-contract` 旧样式断言未动；`.cl-app--bare` 等死规则同样留到 1.4.7。因此本轮 `base.css` 只有 1.4.3 遗留的少量改动，没有新增删除。
5. **保存成功仍走 `?saved=1`**（P1）：`RecordSheet` 保存成功 → pendingNav={path:'/',query:{saved:'1'}} → closed 后 push；`LedgerView` 用现有 `.ledger-toast` 1.8s 并 `router.replace` 清 query，未引入全局 Toast。

### 7.2 风险与遗留

| 级别 | 项 | 说明 / 下一步 |
|---|---|---|
| 高 | 真机键盘 | headless 用 mock visualViewport 验证的是 CSS/状态联动，iOS 真机键盘动画、offsetTop、内部滚动与保存条避让仍需 375/390/430 三档实测；失败时按 R3 降级为「键盘态只保留保存条」 |
| 中 | 系统返回手势 | overlay 路由 + onBeforeRouteLeave 逻辑已写，但浏览器/系统手势下的行为未在真机验证 |
| 中 | 死 CSS | base.css 旧壳/旧记账规则（.app-shell/.topbar/.tabbar/.primary-button 等）与 .cl-app--bare/.cl-page--bare 均为死规则，留待 1.4.7；期间不要误用 |
| 中 | ?saved=1 Toast 竞态 | 从 /record 回 / 时 route watch 重载 + showSavedToast；已实测正常，但极慢设备下 1.8s Toast 可能被下一次保存覆盖（已有 clearTimeout 处理） |
| 低 | 面板顶端公式 | 安全区 59 时 top=111（= safe-top + space-9 + space-1），安全区 47 时 top=99；与 05 §7.4 的 99 相符。若设计希望固定 99，需要 1.4.7 调 token |
| 低 | 构建体积 | gzip +4.59 KB 总量仍在预算内；后续若加设置页 Sheet 注意复用样式 |
| 低 | 停用分类 | 编辑旧记录可保留原分类（只做占位提示），恢复默认分类留 1.4.5（05 R11） |

## 8. Git 状态与下一步

### 8.1 状态

- 分支 `main`，HEAD `5bef907`（Phase 1.4 Tokens），**领先 origin/main 1 个提交**。
- 已跟踪修改 13 个：package.json / package-lock.json / App.vue / main.ts / date.ts / base.css / tokens.css / LedgerView.vue / RecordView.vue / StatisticsView.vue / record-save.ts / date.test.ts / record-save.test.ts。
- 未跟踪：src/components/（含本轮 3 个新组件 + 既有壳组件）、src/composables/、src/styles/（components/layout/reset/typography）、src/views/ledger-summary.ts、tests/unit/ 10 个测试文件、design/phase-1.3、design/phase-1.4（含本报告）。
- **未 commit、未 push、未 deploy**（按 G1：提交/推送需单独授权）。

### 8.2 建议的提交拆分（待授权）

1. `feat(sheet): BottomSheet 退场动画 / busy / 初始焦点 / 拖拽关闭`（S1–S2 + 两个纯函数测试）
2. `feat(record): /record 改为账本页 overlay Sheet`（S3–S6：嵌套路由、RecordSheet、表单组件、删除迁移、契约测试）
3. `test(record): 键盘联动与 headless 实测收尾`（S7 + report）

### 8.3 下一步

1. iPhone 12 真机按 04-iphone-acceptance.md 复验 A/B/C 组（重点是键盘、系统返回手势、抓手拖拽、删除入口可达性）。
2. 真机通过后再申请提交 / 推送 / 发布授权（GitHub Actions 负责测试 + 构建 + 部署）。
3. 1.4.5 设置页 Sheet 化时，复用 BottomSheet 的 confirm 变体与 initialFocus；1.4.7 统一清理死 CSS。

