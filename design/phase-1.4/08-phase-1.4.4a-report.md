# Phase 1.4.4a 交付报告 — 记账编辑界面 Modal 化与 iOS 真机交互修复

> 依据：用户 2026-12-14 的 1.4.4a 任务书（P0 点击失效 / P1 布局不一致 / P1 下滑关闭失效 → 改 Modal）。
> 基线：HEAD 5bef907（Phase 1.4 Tokens，未推送）；上一轮 1.4.4 的 163 例全绿。
> 范围：**只改容器形态、布局与交互**；IndexedDB / 数据结构 / 备份格式 / 金额与日期规则 / 仓储逻辑 / 路由 URL / PWA 配置一律未动。
> 本轮完成后暂停，等待人工（iPhone 真机）验收。

## 0. 一句话结论

1.4.4a 已完成：记账弹层从「底部 Sheet」改为**近全屏 Modal（移动端）/ 居中 Modal（桌面端）**，dialog 通过 Teleport 挂到 body，移除了可点击性根因（top-layer 在账本滚动容器内 + transform/will-change 合成层 + 头部指针拖拽），并统一了日期/备注输入盒模型、让分类区随 body 独立滚动、键盘弹出时 Modal 底边上移。
自动化 171 例全绿、vue-tsc 0、build 通过；headless（Chromium）**101 项检查全部通过（含真实坐标点击与命中测试）、生产包 preview 9 项冒烟全过、0 控制台错误**。
**iPhone 真机本轮未执行（本环境无法运行 iOS Safari），所有真机项待人工验收 —— headless 通过不等于 iOS 真机通过。**

## 1. S1 现状审计

### 1.1 旧结构（1.4.4）

    body
    └─ .cl-app (overflow:hidden; height:100dvh)
       └─ main.cl-scroll (overflow-y:auto; -webkit-overflow-scrolling:touch; 账本页唯一滚动容器)
          └─ .cl-page
             ├─ 账本内容（HeroCard / 分组列表 / RouterView）
             └─ RouterView → RecordView → RecordSheet
                  └─ <dialog class="cl-sheet">（showModal，进入 top-layer）
                     └─ .cl-sheet-panel (will-change:transform；头部 pointerdown 拖拽)

### 1.2 根因（P0 按钮点不到）

| 现象 | 实际原因 | 判断依据 |
|---|---|---|
| 顶部取消 / 删除点不到，部分分类点不到，部分控件又正常 | dialog 虽然 showModal 进入 top-layer，但 DOM 仍在 .cl-scroll（overflow-y:auto + -webkit-overflow-scrolling:touch）内部；iOS WebKit 对这种「滚动容器内的 top-layer」命中测试会按滚动偏移错位——视觉位置正确、hit-test 位置不对，因此出现「看起来在、实际点不到」的局部失效 | headless Chromium 对同一结构做 elementFromPoint：46 个控件全部命中、0 失败 → 说明不是 z-index/pointer-events 的通用问题，而是 WebKit 特有路径；iOS 报障模式与「命中偏移」一致 |
| 拖拽关闭失效/手势与点击互相干扰 | 头部与抓手绑定 pointerdown 拖拽（touch-action:none），与按钮点击、滚动容器手势竞争；且 iOS 上 pointer 事件序列与 touch-action 组合不稳定 | 1.4.4 P1 现象；Modal 形态不再需要下滑关闭 |
| 动画/合成层加重问题 | dialog 入场使用 transform 动画，panel 带 will-change:transform，均产生合成层；iOS 对合成层内 top-layer 的 hit-test 更易偏移 | 代码审计（旧 CSS keyframes / panel 样式） |

结论：**不能用加 z-index 掩盖**。正确修法是让 dialog 从账本滚动容器中彻底脱出（Teleport 到 body），并移除不必要的 transform/will-change 与头部拖拽手势；容器形态同时改为 Modal。

### 1.3 根因（P1 布局/滚动）

| 现象 | 原因 | 修复 |
|---|---|---|
| 日期框与备注框左右边界不一致 | iOS 的 input[type=date] 默认按内容取宽，仅 width:100% 不一定撑满；两者未共用一套显式盒模型 | 两个输入统一 class=cl-field-input：display:block + box-sizing:border-box + inline-size:100% + max/min-inline-size + 统一 padding/border/radius；date 另加 appearance:none |
| 编辑态分类网格被数字键盘遮挡 | Sheet 高度依赖 dvh 计算，body 未成为强约束的独立滚动区；分类多时内容延伸到 footer 下方且不可滚 | Modal 由 top/bottom 定高，header/footer flex:none 固定，body flex:1 + min-height:0 + overflow-y:auto + 底部 padding；分类网格位于 body 内，可完整滚动 |
| 数字键盘/保存条与内容互相顶 | 旧 footer 在 Sheet 内部参与整体布局，键盘态只改 bottom | footer 固定、键区与保存条在 footer；系统键盘打开时 RecordSheet 隐藏自定义键区，Modal 底边按 visualViewport 上移，保存条始终可见 |

### 1.4 DOM / 层级（新结构）

    body
    ├─ #app → .cl-app → main.cl-scroll → .cl-page → 账本 + RouterView → RecordView（薄壳）
    └─ <dialog class="cl-sheet cl-sheet--form">   ← Teleport 到 body，top-layer
       └─ .cl-sheet-panel (flex column; 无 will-change)
          ├─ header.cl-sheet-head (flex:none; 取消 / 标题 / 删除)
          ├─ .cl-sheet-body (flex:1; min-height:0; overflow-y:auto; 表单/分类)
          └─ footer.cl-sheet-foot (flex:none; NumberPad + 保存 / 删除确认 / 放弃条)

### 1.5 Sheet → Modal 差异

| 维度 | 1.4.4 底部 Sheet | 1.4.4a Modal |
|---|---|---|
| 移动端 | 贴底、仅顶部圆角、top≈99/111 | 近全屏：上=安全区+8、下=安全区+8、左右各 12、四角 30px 圆角 |
| 桌面端 | 底部贴边、max-width 680 | 居中：max-width 680、高度 min(100dvh-80, 880)、上下留白 |
| 挂载 | 在 .cl-scroll 内 | Teleport 到 body（生产默认），脱离滚动容器 |
| 动画 | translateY 进出 | 仅透明度淡入淡出，无 transform、无 will-change |
| 关闭手势 | 抓手/头部下滑 | 移除下滑关闭；取消 / Esc / 遮罩（form 不关）/ 系统返回 / 保存删除成功 |
| 键盘 | 面板 bottom 上移 | Modal bottom 上移，height 同步收缩，body 继续独立滚动 |
| 内部结构 | 抓手 + header + body + footer | header + body + footer（复用原有 dialog/焦点/滚动锁/退场/busy/initialFocus 能力） |

### 1.6 改动文件清单

修改（生产代码）：
- src/components/BottomSheet.vue：Teleport 到 body、Modal 布局 CSS、移除拖拽/抓手/pointerdown、透明度动画、桌面媒体查询、键盘 inset、新增 teleport 逃生 prop（默认 true）。
- src/components/RecordFormFields.vue：日期/备注统一 cl-field-input 盒模型；date appearance 修正。
- src/components/RecordSheet.vue：透传 teleport prop；注释更新（行为不变）。
- src/styles/tokens.css：新增 --cl-shadow-modal（明/暗）；--cl-sheet-top / --cl-grabber-* 标记 deprecated（留到 1.4.7 清理）。
- src/main.ts / src/views/LedgerView.vue / src/views/RecordView.vue：注释措辞（Sheet→Modal），无逻辑变更。
删除：
- src/components/sheet-gesture.ts、tests/unit/sheet-gesture.test.ts（下滑关闭功能移除，纯函数无调用方；对应行为由 1.4.4a 的命中/关闭路径测试覆盖）。
新增：
- tests/unit/record-modal.test.ts（8 例 Modal 结构契约）。
修改测试：
- bottom-sheet.test.ts（13 例）、record-sheet.test.ts（16 例）、shell-contract.test.ts（21 例）。
未改（关键约束）：
- src/repositories/*、src/services/backup、src/domain/*、src/views/record-save.ts、路由路径、manifest/SW 配置、package.json 依赖。

### 1.7 潜在回归风险（审计结论）

1. Teleport 后 dialog 不在组件树原位：依赖「dialog 在 .cl-page 内」的旧假设（如全局 CSS 后代选择器）需检查——已 grep 无 .cl-page .cl-sheet 类选择器。
2. iOS Safari 对 input[type=date] 加 appearance:none 是否影响日期轮盘弹出：需真机重点确认（理论上不影响，仍走原生 picker）。
3. 系统返回：已有 onBeforeRouteLeave → canLeaveRoute 保护；本轮 headless 验证了 dirty 拦下 / clean 直接关。
4. 键盘：visualViewport 在 PWA standalone 的事件触发需真机确认；若不上报，回退为「键区隐藏 + 保存条固定」仍可用（见 §7 风险）。
5. 桌面居中 Modal 的 max-height 880 在大屏 4K 下留白较多：符合当前设计语言，观感待人工确认。

## 2. S2 Modal 架构调整（已实现）

- **复用而非重写**：继续使用原生 dialog（焦点陷阱、Esc、background inert、top-layer）、html.cl-sheet-open 滚动锁、closing 退场状态机、busy 拦截、initialFocus、keyboardInset、#actions 插槽；组件名/文件名保持 BottomSheet.vue（不为了改名大改）。
- **Teleport 到 body**：生产默认 teleport=true；仅测试/嵌入式场景可置 false（组件单测用它渲染在 wrapper 内；真实 Teleport 路径另有专门用例 + 生产包 preview 冒烟覆盖）。
- **布局 CSS**：
  - 移动端：position:fixed; top:calc(safe-top + 8px); bottom:calc(safe-bottom + 8px + --cl-sheet-kb); left/right:12px; margin:0 auto; width:auto; max-width:680px; 四角 30px；max-height:none（覆盖 UA dialog 默认）。
  - 桌面（≥640px）：inset:0; margin:auto; width:min(100%-80px, 680px); height:min(100dvh-80px, 880px)，垂直/水平居中。
  - header/footer flex:none；body flex:1 + min-height:0 + overflow-y:auto + -webkit-overflow-scrolling:touch + 底部 padding。
  - 动画仅 opacity（--cl-dur-sheet 入场 / --cl-dur-view 退场，减少动效为 0），不留 transform/will-change。
  - confirm 变体改为内容高度（本轮记账删除确认仍走 RecordSheet 内部 mode，不使用该变体）。
- **关闭能力**：取消按钮（44×44）、Esc、遮罩（form 默认不关）、系统返回（路由守卫）、保存/删除成功后由 pendingNav + closed 统一导航；busy 时全部拦截；有草稿时先出「放弃这笔记录？」44 高 bar。
- **未保存保护/删除确认/保存中拦截**：完全沿用 1.4.4 状态机，仅容器变化。

## 3. S3 表单布局修复（已实现）

- 日期/备注共用 cl-field-input：实测两者宽 **326px、left 32、right 358 完全一致**（390×844）。
- 分类区位于 body 内：28 个分类时 body client 407 / scroll 844，滚动到底后最后一个分类进入可见区且命中测试通过、真实点击可选中。
- 键盘态（mock visualViewport=400，390×844）：Modal 高 303、bottom=358（=844-34-8-444），自定义键区 display:none，保存按钮 y=294..346 完整可见且在 Modal 内；body client 187 仍可滚动；键盘收起后键区恢复、Modal bottom 回到 802。

## 4. S4 交互修复（已实现）

- 结构上消除命中偏移：dialog 的 parentElement = BODY，closest('.cl-scroll') = null；computed transform=none、will-change=auto。
- headless 真实命中测试（elementFromPoint，遍历 dialog 内 46 个控件；按 body 裁剪过滤不可见项）：375/390/393/430、深色、桌面共 6 组，**considered 28–32 项，failures 0**。
- 真实坐标点击（Input.dispatchMouseEvent，非 JS click()）：分类切换、收入/支出切换、数字键盘输入 12.34、备注输入、保存、点行编辑、删除、取消确认、确认删除、取消、放弃、继续编辑全部通过；touchStart/touchEnd 点取消也能关闭。
- 系统返回：有草稿时 history.back() 被拦下（仍在 /record，Modal 未关）；未修改时直接关闭回 /。
- 账本滚动位置：打开/关闭 Modal 前后 .cl-scroll scrollTop 200 → 200 保持。
- 删除/保存后账本刷新、Toast「已保存」正常；数据库写入金额 1234 分、备注正确。

## 5. S5 测试与验证

### 5.1 自动化（全部通过）

| 命令 | 结果 |
|---|---|
| npm test | **18 文件 / 171 例全绿**（1.4.4 为 163） |
| npx vue-tsc -b | exit 0 |
| npm run build | 通过；CSS 46.75 kB / gzip 9.00，JS 250.73 kB / gzip 89.98，precache 11 |

用例变化：bottom-sheet 12→13（删掉下滑手势，改为「无抓手/头部拖动不关闭」+「Teleport 到 body」）；record-sheet 14→16（新增分类逐个点击/收支切换、日期与备注修改后保存）；shell-contract 20→21（Modal 形态契约）；新增 record-modal 8 例；移除 sheet-gesture 4 例（功能移除，非降低门禁）。合计 163→171。
说明：happy-dom 无法做真实 hit-test，因此「命中/触摸」由 §5.2 的 Chromium 真实事件覆盖；单测负责事件触发（trigger('click') 到真实元素）与结构契约。

### 5.2 Headless 实测（Chromium 158，模拟；不等于真机）

脚本 /tmp/verify-p144a2.mjs：**101/101 项通过，0 控制台错误**。关键数据：

| 视口 | Modal rect（x,y,w,h,bottom） | body client/scroll | 命中失败 | 保存按钮 |
|---|---|---|---|---|
| 375×812（safe47） | 12,55,351,715,770 | 375 / 844 | 0 | y 706–758 |
| 390×844（safe47） | 12,55,366,747,802 | 407 / 844 | 0 | y 738–790 |
| 393×852（safe59） | 12,67,369,743,810 | 403 / 844 | 0 | y 746–798 |
| 430×932（safe59） | 12,67,406,823,890 | 483 / 844 | 0 | y 826–878 |
| 390×844 dark | 12,55,366,747,802 | 407 / 844 | 0 | y 738–790 |
| 1440×900（桌面） | 380,40,680,820,860 | 480 / 844 | 0 | y 796–848 |

- 圆角全部 30px；浅色 Modal 背景 rgb(251,250,247)，深色 rgb(25,28,24)；无横向溢出。
- 长分类（28 项）：body 可滚动，滚到底后最后一项可点。
- 生产构建 preview（localhost:4173）9 项冒烟全过：Modal 打开/几何/全控件命中/真实点击保存 1 笔/点行编辑/删除确认/确认删除/0 console error。

## 6. 验收标准逐条对照（用户 §六）

| # | 标准 | 结果 | 证据 |
|---|---|---|---|
| 1 | 日期和备注左右边界一致 | ✅ headless 通过 | 326/32/358 完全一致 |
| 2 | 所有分类均能点击 | ✅ headless 通过 | 28 分类逐项命中 0 失败；真实点击含最后一项 |
| 3 | 分类超出可滚动 | ✅ headless 通过 | body 407/844，滚到底最后分类可见可点 |
| 4 | 顶部取消可点 | ✅ headless 通过 | 真实坐标点击关闭；触摸 tap 亦通过 |
| 5 | 编辑态删除按钮可点 | ✅ headless 通过 | 44×44，真实点击进入删除确认态 |
| 6 | 保存按钮可点 | ✅ headless 通过 | 真实点击写入 IndexedDB 并回账本 |
| 7 | 键盘不遮挡表单/保存 | ✅ headless（模拟） | Modal bottom 358、保存条 294–346、键区隐藏、body 仍滚动 |
| 8 | 新建/编辑/删除业务正确 | ✅ | 单测 + headless 全流程 + DB 断言 |
| 9 | 未保存保护正常 | ✅ | 取消出放弃条；继续编辑/放弃；保存中拦截（单测） |
| 10 | 不丢账本滚动位置 | ✅ | 200 → 200 |
| 11 | 浅色/深色正常 | ✅ headless 通过（深色仅 headless） | 深色 Modal 背景/文字走 token；对比度未重测 |
| 12 | 无横向溢出 | ✅ | 六组视口 overflowX=0 |
| 13 | 无控制台错误 | ✅ headless | dev 全流程 + 生产 preview 均 0 |
| 14 | 不破坏离线与备份 | ✅ 未触碰 | 未改 db/backup/sw/manifest；backup 18 例、money 8 例全绿；dist 正常生成 SW |

## 7. iPhone 真机待验证（本轮未做，必须人工验收）

1. 新建/编辑：取消、分类、日期、备注、数字键盘、保存按钮**逐一点按**（重点：之前点不到的位置）——确认无「可见但点不到」。
2. 编辑态删除：头部删除 → 同 Modal 删除确认 → 取消回编辑（草稿保留）→ 再删除 → 确认删除回账本。
3. 日期/备注：两者左右边界是否一致；点日期是否仍弹出 iOS 原生日期轮盘（本轮给 date 加了 appearance:none）。
4. 键盘：备注聚焦 → 键区收起、保存条完整可见、Modal 上沿不跳；收起后恢复；键盘动画期间 body 是否可滚。
5. 分类滚动：分类多时上下滚动是否顺滑；最后一行是否能滚出且可点。
6. 关闭路径：取消 / Esc（外接键盘）/ 点遮罩（form 不应关闭）/ 系统返回手势（Safari 返回）/ 有草稿时系统返回被拦下。
7. 长列表：账本滚到中部 → 打开/关闭 Modal → 滚动位置是否保持。
8. 深链与刷新：/caelum-ledger/record?id=... 直达编辑；刷新/杀进程重开数据仍在。
9. 浅色/深色、PWA standalone 下的 Modal 安全区（刘海/底部 Home Indicator）是否留白正确。
10. PWA 离线：本轮未改 SW/离线配置，但需在已部署版本上回归（deploy 受 G1 授权约束）。

## 8. 状态分类与交付

| 分类 | 状态 |
|---|---|
| **已实现** | ✅ Modal 架构（Teleport/移动端近全屏/桌面居中/固定头尾/body 滚动/键盘 inset）；表单等宽；分类滚动；移除下滑关闭；系统返回与关闭保护保留 |
| **自动化测试通过** | ✅ 171 例 / 18 文件；vue-tsc 0；build 通过 |
| **Headless 实测通过** | ✅ 101 项真实命中/坐标点击/几何/键盘 mock/滚动/深链/返回 + 生产预览包 9 项；0 console error |
| **iPhone 真机已验证** | ❌ 未执行（本环境无法运行 iOS Safari；不冒充通过） |
| **iPhone 真机待验证** | ⏳ 见 §7 的 10 组验收项 |

### 8.1 风险与遗留

| 级别 | 项 | 处理 |
|---|---|---|
| 高 | iOS 真机交互尚未验证 | 等人工按 §7 验收；若仍有「点不到」，需在真机 Safari 用网页检查器录 elementFromPoint/hit-test 证据再定位 |
| 中 | iOS date input appearance:none 对日期轮盘的影响 | 真机重点看；异常则去掉该行、仅保留 width/box-sizing，并单独处理宽度 |
| 中 | visualViewport 在 PWA standalone 的事件频率 | 真机看键盘动画是否跟手；异常降级为「键区隐藏 + 保存条固定」仍满足不遮挡 |
| 低 | 桌面 Modal 880 max-height 的留白 | 待设计确认 |
| 低 | --cl-sheet-top / --cl-grabber-* 已弃用 | 保留到 1.4.7 统一清理 |
| 低 | 分类顺序 | categories() 无 type 时按主键返回，Sheet 内分类顺序不是 sortOrder（既有行为，本轮未改仓储；如需调整另开任务） |

### 8.2 Git 状态

- 分支 main，HEAD 5bef907（Phase 1.4 Tokens），领先 origin/main 1 个提交。
- 本轮改动未提交：已跟踪修改仍为 13 个文件（其中本轮实际改的是注释类 main.ts/LedgerView/tokens 等）+ 未跟踪的组件/测试/设计文档；**未 commit、未 push、未 deploy**。
- 本轮未新增任何依赖；未改动 IndexedDB Schema / 备份格式 / 金额精度 / 路由 URL / PWA 配置。
- 后台任务：dev server、preview server、headless Chrome 均已停止。

### 8.3 下一步

1. 人工按 §7 在 iPhone 12（390×844）与 iPhone 16（393×852）上验收，重点回归「取消 / 删除 / 分类 / 保存」四个点按路径。
2. 若发现问题，请附：页面、操作步骤、是否 standalone、键盘是否弹出、Safari 网页检查器 Console 截图。
3. 真机通过后再申请提交 / 推送 / 发布授权（G1 逐动作判定）。

