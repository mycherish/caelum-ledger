# Phase 1.4.4b 专项诊断报告 — iOS PWA Standalone 点击失效

> 依据：1.4.4b 任务书（Safari 正常 / PWA standalone 部分按钮点不到）。
> 约束：第一轮只做诊断，不修改生产代码；本报告不猜根因、不盲目加 z-index，修复方案只作为候选列出。
> 环境限制：当前环境无法运行 iOS WebKit / iOS Safari / iPhone 模拟器；真机数值必须由你按 README 采集后回传。
> 状态：根因未定位（等待真机数据）；已交付可执行的诊断工具与采集手册。

## 0. 交付物与结论

| 交付物 | 路径 | 说明 |
|---|---|---|
| 诊断探针 | diagnostics/phase-1.4.4b/probe.js | 环境快照 / Modal 几何 / elementFromPoint 命中表 / 触摸事件链 / 面板复制 JSON |
| 构建产物注入器 | diagnostics/phase-1.4.4b/inject-into-dist.mjs | 只改 dist，不改 src；重新 build 即消失 |
| 真机操作手册 | diagnostics/phase-1.4.4b/README.md | Safari / Standalone 两种模式采集步骤、Web Inspector、判读规则 |
| Chromium 工具自测截图 | design/phase-1.4/screens/p144b-probe-chromium.png | 仅证明探针可用，不代表 iOS 验证 |

一句话：已在 Chromium 证明诊断工具本身可用（22 项工具自测 + 11 项面板/顶层验证全过），但 iOS Safari 与 PWA Standalone 的真实数据尚未采集，根因无法确认，生产代码未改。请按 README 在 iPhone 上各跑一次、回传 safari.json / standalone.json。

## 1. 第一阶段：环境差异诊断（采集模板 + 判读规则）

### 1.1 采集模板（与任务书 10 项一一对应）

| # | 字段（探针 JSON 路径） | Safari | Standalone |
|---|---|---|---|
| 1 | innerWidth / innerHeight（env.layout.innerWidth/innerHeight） | 待采集 | 待采集 |
| 2 | documentElement.clientWidth/Height（env.layout.clientWidth/clientHeight） | 待采集 | 待采集 |
| 3 | visualViewport.width/height（env.visualViewport.width/height） | 待采集 | 待采集 |
| 4 | visualViewport.offsetTop/offsetLeft（env.visualViewport.offsetTop/offsetLeft） | 待采集 | 待采集 |
| 5 | visualViewport.pageTop/pageLeft（env.visualViewport.pageTop/pageLeft） | 待采集 | 待采集 |
| 6 | window.scrollX/scrollY（env.layout.scrollX/scrollY） | 待采集 | 待采集 |
| 7 | devicePixelRatio（env.layout.devicePixelRatio） | 待采集 | 待采集 |
| 8 | navigator.standalone（env.mode.navigatorStandalone） | 待采集 | 待采集 |
| 9 | matchMedia(display-mode: standalone)（env.mode.displayModeStandalone） | 待采集 | 待采集 |
| 10 | env(safe-area-inset-*) 实际值（env.safeArea.top/right/bottom/left） | 待采集 | 待采集 |

探针附加字段（用于排除误判）：env.mode.displayModeFullscreen / MinimalUi、env.scrollLock（html/body/.cl-scroll 的 overflow、class、inert）、env.dialogPresent、env.serviceWorkerController、env.assets（当前加载的 JS/CSS/manifest URL）、env.documentLastModified。assets 与 serviceWorker 用来排除主屏幕 PWA 缓存旧 build（Safari 正常、PWA 异常的常见原因之一）。

### 1.2 判读规则（拿到两份 JSON 后按规则定位，不靠猜）

| 数据现象 | 指向的问题 |
|---|---|
| 两模式 innerHeight / vv.height / vv.offsetTop 不同，但 Modal rect 未跟随 | 视口/坐标体系问题 |
| vv.offsetTop 或 pageTop 非 0，且 touch 坐标与 rect 存在等量偏移 | layout viewport 与 visual viewport 不一致 |
| rect 正确、触摸点落在 rect 内，但 elementFromPoint 返回 dialog/backdrop/别的元素 | top-layer 命中或遮挡问题 |
| 控件 rect 超出 visualViewport，被状态栏或 Home Indicator 压住 | safe-area / fixed 定位问题 |
| hit 指向 .cl-keypad、footer、save 等其它元素 | 遮挡/层叠（不是事件绑定问题） |
| 控件 disabled=true 或祖先 inert=true | 业务状态或 inert 问题 |
| 两模式 assets 的 JS hash 不同 / serviceWorker.caches 里存在旧版本 | PWA 缓存旧版本，先排除再谈 hit-test |
| touchstart 有、touchend 有、click 没有 | 触摸被拦截/取消（看 defaultPrevented、pointercancel） |

### 1.3 当前 Chromium 参考值（仅工具自测，不代表 iOS）

| 字段 | Chromium（390x844 mobile 模拟） |
|---|---|
| innerWidth/innerHeight | 390 / 844 |
| clientWidth/clientHeight | 390 / 844 |
| vv.width/height/offsetTop/pageTop | 390 / 844 / 0 / 0 |
| navigator.standalone | false（Chrome 无此属性） |
| display-mode standalone | false（本机 Chrome 不支持 display-mode 媒体模拟） |
| safe-area（env()） | 0/0/0/0（headless 无安全区；本机 Chrome 158 不支持 Emulation.setSafeAreaInsets） |
| assets | assets/index-DDgiaFi6.js、assets/index-B7PkG0xH.css、manifest.webmanifest、__p144b-probe.js |

## 2. 第二阶段：真实触摸命中诊断（工具能力 + Chromium 自测）

### 2.1 探针每个控件记录什么

新建 Modal 内共 26 个控件（取消、支出、收入、8 分类、日期、备注、12 键盘键、保存）；编辑态额外删除（27 个）。每个控件记录：

- rect / 中心点 / insideViewport / 是否被滚动容器裁剪（clipper：哪个祖先、其 rect、overflow）；
- elementFromPoint 返回元素 + elementsFromPoint 栈（前 6 层）；
- 是否 disabled、祖先是否 inert、pointer-events / visibility；
- 事件链：touchstart、touchend、pointerdown、pointerup、pointercancel、click、focusin（window capture，passive）；
- 每个事件：客户端坐标 + page 坐标、target、target rect、composedPath 前 8 层、elementFromPoint 命中、hitMatchesTarget、defaultPrevented、pointerType/pointerId，以及事件发生瞬间的 Modal 几何与环境快照。

### 2.2 Chromium 自测结果（工具可用性，非 iOS 结论）

| 项 | 结果 |
|---|---|
| 命中表 | 26 个控件全部 considered，0 失败 |
| 真实触摸（CDP touchStart/touchEnd） | 记录到 touchstart/touchend/pointerdown/pointerup/click；点 (84,572) 命中 button.cl-keypad-key；hitMatchesTarget=true |
| 真实坐标点击 | 取消、分类、保存、放弃等均通过 |
| 事件路径示例 | touchstart target=button.cl-keypad-key > div.cl-keypad > footer.cl-sheet-foot > div.cl-sheet-panel > dialog.cl-sheet > body > html.cl-sheet-open > document |
| 面板 | 收起胶囊 82x30；点开可展开；Modal 打开时面板仍可命中（见 §3 第 8 项） |

### 2.3 iOS 采集步骤（待执行）

按 README §2/§3，分别在 Safari 与主屏幕 standalone 中：打开 Modal → 依次点 8 类控件（取消/支出/收入/分类/日期/备注/键盘/保存）→ 每次点不到时记录面板「最近事件」的 target / hit / match → 最后复制 JSON。探针会自动把本次运行的 26/27 个控件命中表与最近 50 个事件写入 report()。

## 3. 第三阶段：Modal 专项检查（静态审计 + Chromium 证据 + 真机待验）

BottomSheet.vue 当前实现（1.4.4a 后）检查结果：

| # | 检查项 | 代码事实 | Chromium 证据 | iOS 待验 |
|---|---|---|---|---|
| 1 | 是否正确 showModal() | openSheet() 调用 dialog.showModal()，异常时回退 setAttribute(open) | dialog.matches(:modal)=true | 待采集 |
| 2 | dialog 是否始终在 BODY 下 | Teleport to body（默认 teleport=true） | parentIsBody=true，closestScroller=null | 待采集 |
| 3 | 是否在 Top Layer | 由 showModal 进入 | :modal=true；面板移入 dialog 后仍可命中 | 待采集 |
| 4 | 是否被 transform/filter/contain 祖先影响 | 无 will-change；动画只改 opacity；祖先只有 body/html | dialog computed transform/filter/contain=none、willChange=auto；祖先全部 none | 待采集 |
| 5 | body/html 滚动锁定 | html.cl-sheet-open + html/body overflow hidden；.cl-scroll overflow hidden | 打开后 htmlClass=cl-sheet-open、htmlOverflow=hidden、clScrollOverflow=hidden | 待采集 |
| 6 | inert 是否错误作用 | 未显式设置 inert；showModal 由 UA 将背景 inert；探针读 htmlInert/bodyInert 与控件 closest(inert) | htmlInert=false、bodyInert=false | 待采集 |
| 7 | fixed 是否受 visualViewport 变化影响 | top/bottom 基于 layout viewport + --cl-sheet-kb（keyboardInset） | 1.4.4a 已验键盘 mock 下 bottom=358；本轮探针记录 vv 与 rect 供真机核对 | 待采集 |
| 8 | Teleport 后事件与 Vue 状态是否正常 | Teleport 默认 true；事件经 window capture 正常冒泡 | 真实点击 keypad 后金额变化，保存/取消/放弃流程正常，事件链完整 | 待采集 |
| 9 | 键盘弹出时几何是否异常 | RecordSheet 用 useVisualViewport 写 --cl-sheet-kb；键区 v-show 隐藏 | 1.4.4a mock：Modal bottom 358、保存 y294-346、键区 none | 待采集 |

补充：诊断面板本身也必须在 top-layer 之上才能覆盖 Modal。探针做法是 Modal 打开时把面板 div 临时追加到该 dialog 内（top-layer 内容），关闭时移回 body；Chromium 验证面板展开后 elementFromPoint 仍命中面板自身，且不影响记账 Modal。这是诊断工具行为，不是应用修复。

## 4. 第四阶段：Standalone 专项回归工具

- 探针面板实时显示：当前模式（navigator.standalone / display-mode）、viewport 与 safe-area、Modal 几何（rect/header/body/footer/save/cancel/delete/keypad/bodyScroll）、触摸坐标、elementFromPoint 命中元素、最近 6 条事件及完整 JSON（可复制）。
- 采集方式一（推荐，独立于主机环境）：npm run build → node diagnostics/phase-1.4.4b/inject-into-dist.mjs → npm run preview -- --port 4173 --host 0.0.0.0 → iPhone Safari 打开 → 添加到主屏幕 → 从主屏幕启动采集。
- 采集方式二：Safari Web Inspector 的 Console 整段粘贴 probe.js，再调 __P144B.report()。适合 iOS 16.4+ 可直接检查主屏幕 Web App 的场景。
- Chromium 工具验证：22/22 工具自测 + 11/11 面板/顶层验证全过，0 console error；截图见 design/phase-1.4/screens/p144b-probe-chromium.png。
- iOS 真机未验证（本环境限制）。

## 5. 具体失效位置（当前无法指定）

没有 iOS 真机数据，不能负责任地写出哪一个按钮、哪一条 CSS 导致。探针会在真机上直接给出每个控件的 rect、触摸坐标、elementFromPoint、事件链；回传后即可定位到具体控件与具体层：rect 正确但 hit=dialog/backdrop → top-layer 命中；hit=footer → 遮挡；touch 有但 click 无 → 事件被取消。

## 6. 候选根因与判别证据（未定位，先列判别方法）

| 候选 | 假设 | 判别证据（来自探针） |
|---|---|---|
| A | 主屏幕 PWA 仍在跑旧 build（Safari 是新版） | 两模式 env.assets 的 JS/CSS hash 不同；serviceWorker.caches 有旧版本；删除图标+清站点数据后复测是否恢复 |
| B | layout viewport 与 visual viewport 在 standalone 下分叉 | vv.height/offsetTop/pageTop 与 innerHeight/scrollY 不一致；touch 坐标与 rect 偏移量等于 offset；Modal rect 未跟随 vv |
| C | top-layer 命中偏移/被 backdrop 覆盖（WebKit 特性） | 控件 rect 正确、触摸点落在 rect 内，但 elementFromPoint 返回 dialog/backdrop 或祖先；栈中控件不在最上层 |
| D | safe-area / fixed 定位在 standalone 下不同 | env.safeArea 两模式不同；Modal rect 超出 visualViewport 或被状态栏/Home Indicator 覆盖 |
| E | visualViewport 事件在 standalone 下不触发（键盘后 inset 不更新） | 键盘弹出后 vv.height 变化，但 --cl-sheet-kb 不变、Modal bottom 不变；保存/取消坐标偏移 |
| F | 触摸被滚动容器/手势取消 | touchstart 有、touchend 有、click 无；defaultPrevented=true；pointercancel 出现在事件链 |
| G | 控件 disabled/inert（状态问题） | 命中表 disabled=true 或 closest(inert) 非空；对应保存中/删除中/校验未过 |

说明：Safari 正常、PWA Standalone 异常最容易先命中的是 A（旧版本缓存）与 B/C（视口/命中体系），但必须以数据为准。

## 7. 最小修复方案（候选，待根因确认后再实施，本轮不改）

| 若根因为 | 最小修复方向（不改业务/数据/路由） | 风险 |
|---|---|---|
| A 旧缓存 | 仅调 SW/缓存更新策略（已有 prompt 更新提示，可加版本自检/清旧缓存）；或验收时强制删图标重建 | 不触碰 UI/业务 |
| B 视口偏移 | Modal 几何改用 visualViewport 计算（top/bottom 参考 vv.offsetTop/height），保留现有键盘 inset | 需真机回归键盘/旋转 |
| C top-layer 命中 | 回退方案：Modal 改为非 top-layer 的 fixed 覆盖层（保留焦点陷阱、手动背景 inert），或只把 dialog 内容移出 top-layer | 改动较大，需完整回归 |
| D safe-area | 调整 top/bottom 的 safe-area 计算（env() 在 standalone 的真实值） | 影响所有机型间距 |
| E vv 事件 | 为 keyboardInset 增加 focus/blur/scroll/resize 兜底与 rAF 校正 | 性能与闪烁 |
| F 事件拦截 | 调整 touch-action / 滚动锁 / backdrop pointer-events；不改关闭保护 | 可能影响滚动 |
| G 状态 | 不是应用 bug，按业务状态解释 | 无 |

根因确认前不实施任何修复（符合本轮约束）。

## 8. 回归测试方案（修复后执行）

1. 自动化：保持现有 171 例全绿；为最终修复补纯函数/结构测试，不降低现有断言。
2. Chromium：重跑本轮 verify 脚本 + 1.4.4a 的 101 项真实坐标命中套件（375/390/393/430/桌面、明暗、键盘、长分类、滚动、深链）。
3. 真机矩阵：iPhone 12（390x844）、iPhone 16（393x852）、SE（375x667）、Plus（430x932）；每台测 Safari + 主屏幕 Standalone；浅/深色；键盘弹出/收起；分类多与少；旋转；长列表滚动保持。
4. 业务回归：新建/编辑/删除/取消/未保存保护/保存失败/删除失败/深链/刷新/备份恢复/离线。
5. 数据安全：探针只读 DOM 与事件，不写 IndexedDB；修复前后导出备份对比账单数不变。

## 9. 状态标记（按任务书要求）

| 分类 | 状态 |
|---|---|
| 已定位根因 | ❌ 未定位（本环境无 iOS WebKit，需真机探针数据） |
| 已实施修复 | ❌ 未实施（本轮只诊断，生产代码未改，符合约束） |
| Chromium 验证 | ✅ 仅诊断工具/当前结构：22/22 + 11/11 + 0 console error；不代表 iOS |
| Safari 真机验证 | ❌ 无法在当前环境执行 |
| PWA Standalone 真机验证 | ❌ 无法在当前环境执行 |

## 10. 下一步（等你操作）

1. Mac 上执行：npm run build → node diagnostics/phase-1.4.4b/inject-into-dist.mjs → npm run preview -- --port 4173 --host 0.0.0.0。
2. iPhone Safari 打开 http://<Mac-IP>:4173/caelum-ledger/，按 README §2 采集 safari.json + 面板截图。
3. 分享 → 添加到主屏幕 → 从主屏幕启动，按 README §3 采集 standalone.json + 面板截图。
4. 把两份 JSON、四块面板截图、具体失败控件与现象发回；我据此定位根因并给最小修复方案（确认后再动手）。
5. 若 Web Inspector 能检查主屏幕 Web App，优先用 Console 的 __P144B.report() 取同一份数据。

## 11. 本轮改动与 Git 状态

- 生产代码：未改（src/、tests/、路由、数据层、PWA 配置均未改）。
- 新增未跟踪：diagnostics/phase-1.4.4b/（probe.js、inject-into-dist.mjs、README.md）、本报告、Chromium 自测截图。
- 分支 main，HEAD 5bef907，领先 origin/main 1 个提交；未提交、未推送、未发布。
- 探针只存在于 dist 构建产物（重新 build 即消失），不在 src。
- 后台任务：dev/preview/headless Chrome 均已停止，无遗留进程。

### 附：隐私说明

探针只读取当前 DOM 的几何/文本摘要与最近事件，不读取 IndexedDB，不收集账单列表数据；但事件 target 的文本摘要可能包含你点到的按钮文字（通常不含金额）。复制 JSON 后请自行检查，外发前可删除 events 中不需要的字段。
