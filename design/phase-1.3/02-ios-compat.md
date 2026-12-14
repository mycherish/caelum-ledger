# iOS 18 / iOS 27 与 Safari PWA 兼容性矩阵

> 调研对象：Caelum Ledger（云岫账本）Design System 的 **双呈现**（iOS 18 传统导航 / iOS 27 适度 Liquid Glass）在 Safari 与主屏幕 Web App 中的可行性。
> 调研时间：2026-12-13（Asia/Shanghai）。
> 调研方式：本次会话的 `web_search` 工具不可用（上游 API 402 余额不足），改用 `web_fetch` 直接抓取 **Apple 官方文档 JSON / WebKit 官方博客 / caniuse 逐版本数据**，并用 `webkit.org?s=` 站内检索定位文章；不依赖训练记忆中的版本号，每条事实附来源 URL。
> 证据标准：**能查到官方或可复核数据源的写「事实」；只有间接推断的写「推断」并给验证方法；查不到的一律写「资料不足 / 待真机验证」**，不把推断写成事实。
> 交付物：本文件（`design/phase-1.3/02-ios-compat.md`）为本次调研唯一写入文件；**未修改任何项目代码、未安装依赖、未执行 git 操作**。

---

## 0. 结论速览

1. **版本断点要按「iOS 18 → iOS 26 → iOS 27」三代看**：Liquid Glass 是 iOS 26 引入的（SwiftUI `glassEffect` 的可用性标记为 iOS 26.0+），iOS 27 是在其上的**收敛与可读性修正**——Apple 官方 iOS 27 更新说明明确写「Liquid Glass 优化提升了整体易读性，设置中新增的滑块可让你在超透明与全色调之间自定义其外观」。这意味着 Web 端模拟时**默认应偏向「regular 变体 + 高对比度」**，把「超透明」当作可选项而不是默认值。
2. **渲染材质能力足够，但「玻璃的物理感」不够**：`backdrop-filter` 在 iOS 18 起可用无前缀写法（更早需 `-webkit-`），`@supports` 可优雅检测；但原生 Liquid Glass 的**折射/色散/镜面高光/动态 scroll edge effect**在 Safari 中没有任何 API。Web 只能做「模糊 + 饱和度 + 半透明描边」的近似。
3. **能力矩阵里真正的分水岭是 iOS 18 vs iOS 26，不是 iOS 27**：View Transitions 同文档 iOS 18.0 可用、跨文档 iOS 18.2 可用；**滚动驱动动画（`animation-timeline`）要到 iOS 26.0**；`accent-color` 到 iOS 26.2 才完整。iOS 27 主要新增的是 `appearance: base-select`、scroll anchoring、`:heading`、`revert-rule`、`stretch` 等——对「账本」这类界面收益有限。
4. **PWA 的规则在 iOS 26 发生了根本变化**：WebKit 官方说明「从 iOS 26 / iPadOS 26 起，**默认任何网站添加到主屏幕都以 Web App 打开**，且 Safari 不再有 installability 要求」。`manifest` 不再是「能不能独立打开」的开关，而是「独立打开后长什么样」的配置。
5. **有三个能力在 iOS 上永久/长期缺失，必须走替代方案**：`navigator.vibrate()`（iOS 从未支持）、Background Sync（iOS 从未支持）、`prefers-reduced-transparency`（到 iOS 27.2 仍不支持）——最后一条直接决定「降低透明度」辅助功能**无法用 CSS 检测**。
6. **性能风险集中在 `backdrop-filter` 的「面积 × 层数 × 动态程度」**：iPhone 12 上全屏玻璃化 + 滚动中持续重绘是最坏组合。Apple 自己在 Liquid Glass 采纳指南里就要求「克制使用」「合并多个玻璃效果以改善渲染性能」——这条对 Web 同样成立（推断，需真机验证）。

---

## 1. 事实基线与版本口径

### 1.1 三代系统 / Safari 的时间线

| 系统 | 同代 Safari | 关键时间点（可复核） | 设计语言 | 来源 |
|---|---|---|---|---|
| iOS 18 / iPadOS 18 | Safari 18（18.0 → 18.6） | Safari 18.0 发布说明标注 **Released September 16, 2024 — 18.0 (20619.1.26)** | Liquid Glass 之前的基线：标准材质 + 传统导航 | [Safari 18 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-18-release-notes)、[WebKit：Safari 18.0](https://webkit.org/blog/15865/webkit-features-in-safari-18-0/) |
| iOS 26 / iPadOS 26 | Safari 26（26.0 → 26.6） | [WebKit：Safari 26.0](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/) 发布于 **2025-09-15**，正文写明「Safari 26.0 for iOS 26」 | **Liquid Glass 首次引入**；App 图标分层/light·dark·clear·tinted 变体 | [WebKit 26.0](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/)、[SwiftUI glassEffect（iOS 26.0+）](https://developer.apple.com/documentation/swiftui/view/glasseffect(_:in:)) |
| iOS 27 / iPadOS 27 | Safari 27（27.0 → 27.3） | [WebKit：Safari 27.0](https://webkit.org/blog/18325/webkit-features-for-safari-27-0/) 发布于 **2026-09-17**；Apple 支持页 2026-12 已列出 27.0.1 / 27.2 / 27.2.1 更新 | **Liquid Glass 收敛**：提升易读性 + 新增「超透明 ↔ 全色调」滑杆 | [WebKit 27.0](https://webkit.org/blog/18325/webkit-features-for-safari-27-0/)、[iOS 27 更新说明（Apple 支持）](https://support.apple.com/zh-cn/149076) |

> **关于版本号跳变**：Apple 在 2025 年把系统版本从 18 直接跳到 26（官方文档中同时出现「iOS 26」与「Safari 26」的绑定表述）。因此本文件的「iOS 18」「iOS 27」两个断点之间**必须先穿过 iOS 26 这一代**；矩阵里凡是在 iOS 26 落地的能力，iOS 27 一律继承。
> 版本号绑定证据（同期发布的明确写法）：[WebKit：Safari 18.2](https://webkit.org/blog/16301/webkit-features-in-safari-18-2/) 原文「Safari 18.2 is available on iOS 18.2, iPadOS 18.2, visionOS 2.2, macOS Sequoia 15.2…」。

### 1.2 设备与视口基线（含一处需要修正的前提）

任务给出的「iPhone 12（375×812pt）」与 Apple 的像素规格不一致：**iPhone 12 的逻辑尺寸是 390×844pt（1170×2532 物理像素 @3x）**；375×812 对应的是 iPhone X / XS / 11 Pro 一代。

| 设备 | 逻辑尺寸（pt） | 备注 | 可信度 |
|---|---|---|---|
| iPhone X / XS / 11 Pro | 375 × 812 | 刘海 + Home Indicator 的首代基线 | 行业通用值，**推断**（见 R1 验证法） |
| **iPhone 12 / 12 Pro / 13 / 14** | **390 × 844** | 任务所称「iPhone 12 375×812」应更正为此行 | **推断**：由 1170×2532 ÷ 3 得出；本环境无法抓到 Apple 技术规格页（返回的是 iPhone 12 Pro Max 页且正文由 JS 注入） |
| iPhone 15 Pro Max / 16 Plus | 430 × 932 | 大屏单手临界 | 推断（同上） |
| iPhone 16 Pro / 17 Pro | 402 × 874 | 现代中杯基准 | 推断（同上） |
| iPhone 16 Pro Max / 17 Pro Max | 440 × 956 | 当前最大 | 推断（同上） |

> **处理建议**：设计 token 不要写死任何一台设备的 px。用 `env(safe-area-inset-*)` + `dvh` + 断点区间（≤389 / 390–401 / 402–429 / ≥430）表达，真机验收时再回填实测值。原因：安全区与视口高度在**导航栏收起/展开、旋转、键盘弹出**时都会变，任何硬编码都会在某一态失配（本节为工程判断，非官方数据）。

---

## 2. 设计语言演进

### 2.1 iOS 18：Liquid Glass 之前的基线

Apple 现行 HIG 把材质分成两类，这个二分法正好标出 iOS 18 的位置：**「Liquid Glass」** 与 **「标准材质（standard materials）」**。

- **标准材质**用于「内容层内的视觉区分」，例如 App 背景；HIG 明确要求「用标准材质与模糊、vibrancy、混合模式来表达内容层下的结构」→ 这正是 iOS 18 时代导航栏/标签栏的做法（半透明 + 模糊 + vibrancy）。来源：[HIG Materials](https://developer.apple.com/design/human-interface-guidelines/materials)
- **iOS 18 的导航形态是「贴边、不悬浮、随内容层固定」**，而不是 iOS 26 之后「浮在内容之上、内容可从底下透出」的形态。→ **推断**：HIG 现行 Tab bars 页面对 iOS 的描述已是浮动形态（「A tab bar floats above content at the bottom of the screen. Its items rest on a background that allows content beneath to peek through.」），反向说明旧形态是贴底不悬浮；Apple 的 [Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass) 也把这次变化称为「visual refresh」。**待真机截图比对（R2）**。
- **iOS 18 时代已固化、且至今未变的设计常量**（可直接沿用为 Design System 地基）：
  - App 图标在 iOS 18 是「单层/少层」图标（Apple 用 Podcasts 图标做 iOS 18 vs Liquid Glass 的分层对照）；来源同上 Adopting Liquid Glass。
  - 独立 Web App 的启动行为由 `apple-mobile-web-app-capable` 决定、状态栏样式由 `apple-mobile-web-app-status-bar-style` 决定；来源：[Apple：Configuring Web Applications](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html)
- **所以「iOS 18 呈现」的准确工程定义**：不透明或轻磨砂的 NavBar/TabBar、无浮起、无滚动边缘模糊、层级靠底色与分隔线表达。这是一个**视觉降级分支**，不是「旧系统兼容分支」——两者在 iOS 27 上都要能渲染。

### 2.2 iOS 26：Liquid Glass 的核心特征

官方定义（可直接引用给设计评审）：

- **是什么**：「Liquid Glass 是一种动态材质，把玻璃的光学特性与流动感结合起来，形成一个**独立的功能层**，用于控件与导航元素」；「它允许内容从下方滚过并透出来，同时保持控件与导航的可读性」。来源：[Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass)、[HIG Materials](https://developer.apple.com/design/human-interface-guidelines/materials)
- **分层纪律（最重要的一条）**：
  - **不要**在内容层使用 Liquid Glass；内容层用标准材质（如 App 背景）。
  - 例外：内容层里的**瞬时交互控件**（slider/toggle）在激活时可以呈现玻璃外观。
  - 「Liquid Glass 要克制使用」，只用在最重要的功能元素上。来源：[HIG Materials](https://developer.apple.com/design/human-interface-guidelines/materials)
- **两种变体**：
  - `regular`：模糊并调整背景亮度以保持可读性；多数系统组件用它；有大量文字的场景（alert/sidebar/popover）必须用它。
  - `clear`：高度透明，用于浮在**媒体内容**（照片/视频）之上的组件；需要时可加 **35% 不透明度的暗化层**；否则对比度不够。来源：[HIG Materials](https://developer.apple.com/design/human-interface-guidelines/materials)
- **滚动边缘效果（scroll edge effect）**：内容滚到 bar 底下时，系统会「模糊并降低背景内容的不透明度」来维持可读性。这是 iOS 26 导航可读性的关键机制，Web 端**没有自动等价物**。来源：同上。
- **对导航/工具栏的具体影响**：
  - Tab bar 浮动、内容从底下透出；带 accessory（如 MiniPlayer）时可随滚动**最小化**，点 tab 或滚回顶部恢复。来源：[HIG Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars)
  - Toolbar 倾向「用标准图标代替文字」以减少拥挤，且**每个图标必须有无障碍标签**。来源：[Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass)
  - 不允许把多个玻璃元素**层叠/拥挤**放置；优先使用系统间距而不是自定义间距。来源：同上。
- **可访问性适配是系统级开关**：用户可选择 Liquid Glass 的偏好外观，或开启「降低透明度/减少动态效果」，这些设置**会移除或修改效果**。来源：同上。

### 2.3 iOS 27 相对 iOS 26 的演进（可确证部分 + 资料不足声明）

**可确证（Apple 官方 iOS 27 更新说明原文）**：

> 「**Liquid Glass 优化提升了整体易读性**，『设置』中新增的滑块，可让你在**超透明与全色调之间**自定义其外观。」——[Apple 支持：关于 iOS 27 更新](https://support.apple.com/zh-cn/149076)

工程含义（三条，均为**推断**，但方向明确）：

1. **默认值更保守**：iOS 26 的争议点是「太透明导致文字可读性下降」，iOS 27 用「提升易读性」作为官方措辞回应 → 默认态的对比度应比 iOS 26 更高。**验证方法**：同一张账本列表在 iOS 26 与 iOS 27 上截图对比同一位置的 NavBar 背景亮度（R3）。
2. **透明度成为用户可调的一维**（超透明 ↔ 全色调滑杆）→ 设计系统里「玻璃浓度」应该是 **token 化的一档变量**（例如 0.55 / 0.72 / 0.92 三档不透明度 + 对应的描边/阴影），而不是散落在组件里的魔数。
3. **不应把「超透明」当默认**：官方措辞是「提升易读性」，说明系统默认档位并不在滑杆的最透明端。

**明确「资料不足」的部分**（不写、不猜）：

- iOS 27 是否新增了 **glass 相关的 SwiftUI 新 API / 新变体**：未能从公开文档确证。已核实的只有 iOS 26 引入的 `glassEffect(_:in:)`（availability 明确为 iOS 26.0+，见 [SwiftUI 文档](https://developer.apple.com/documentation/swiftui/view/glasseffect(_:in:))）。iOS 27 是否有 `Glass` 的新枚举值/新容器 API，**资料不足（R4）**。
- iOS 27 是否有**新的透明度/材质 HIG 章节**：HIG 页面是无版本号的「当前版」，无法从页面本身判断哪一段是 27 新增；本环境无法访问 HIG 的历史版本（Wayback 拉取失败）。**资料不足**。
- iOS 27 对第三方 App 的「强制 tinted」策略是否存在：无官方表述，**资料不足**。

**iOS 27 在 Web 平台侧的可确证变化**（与设计相关度低，但会影响组件实现）：

- Safari 27.0（2026-09-17）新增：**可完全自定义的 `<select>`**（`appearance: base-select` + `::picker-icon` + `::checkmark` + `<selectedcontent>`）、**scroll anchoring**、transform-aware anchor positioning、`:heading`、`revert-rule`、`stretch` 关键字。来源：[WebKit：Safari 27.0](https://webkit.org/blog/18325/webkit-features-for-safari-27-0/)、[WWDC26：WebKit in Safari 27 beta](https://webkit.org/blog/17967/news-from-wwdc26-webkit-in-safari-27-beta/)
- 对记账 App 最实用的一条是 **`appearance: base-select`**：分类/账户选择器可以用原生 `<select>` 获得键盘与无障碍支持，再自定义外观；不支持时自动回退原生渲染（渐进增强）。

### 2.4 第三方 Web App 能借鉴什么 / 什么根本不可用

| 能力 | 原生（iOS 26/27） | Safari 里的现实 | 判定 | 来源 |
|---|---|---|---|---|
| 玻璃材质 | `glassEffect` / `UIVisualEffectView`，含折射、色散、镜面高光 | `backdrop-filter: blur() saturate()`，只有「模糊 + 调色」 | **可近似，不可等价** | [HIG Materials](https://developer.apple.com/design/human-interface-guidelines/materials)、[glassEffect](https://developer.apple.com/documentation/swiftui/view/glasseffect(_:in:)) |
| 滚动边缘效果（自动模糊渐隐） | 系统自动 | 无；只能用渐变 `mask-image` 手工模拟 | **不可用，需自实现** | [Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass) |
| 玻璃形状变形/合并动画 | `GlassEffectContainer` 级别的形状融合 | 无 | **不可用** | 同上（「Combine custom Liquid Glass effects…」） |
| 触感反馈 | Haptic Engine | `navigator.vibrate` 在 iOS Safari **从未支持** | **不可用** | [caniuse: Vibration API](https://caniuse.com/mdn-api_navigator_vibrate) |
| 系统字体/动态字体 | Dynamic Type | 只能 `font-size` + 系统字体栈；无 Dynamic Type API | **部分** | — |
| 安全区/状态栏 | 自动 | `viewport-fit=cover` + `env(safe-area-inset-*)` | **可用** | [WebKit：Designing Websites for iPhone X](https://webkit.org/blog/7929/designing-websites-for-iphone-x/) |
| 声音/触感「点击」反馈 | 系统 | 无触感；只有 CSS 视觉/动画反馈 | **不可用（触感）** | 同上 caniuse |
| 页面转场 | 系统导航动画 | View Transitions API（同文档 iOS 18+、跨文档 iOS 18.2+） | **可用** | [WebKit 18.2](https://webkit.org/blog/16301/webkit-features-in-safari-18-2/) |

> 结论一句话：**Web 端能复刻的是「材质层级的语义」（功能层浮在内容层之上、内容可透出、边缘可读性优先），不能复刻的是「玻璃的物理行为」**。这也是为什么本项目的 iOS 27 呈现应该停在「适度」——做多了只会得到「磨砂塑料」，反而丢掉 Apple 的克制感。

---

## 3. Safari / WebKit 能力矩阵（iOS 18 vs iOS 27）

> 判定口径：✅ 支持 / ◐ 部分支持（有已知限制或需前缀）/ ❌ 不支持。
> **iOS 18 列 = Safari 18.x**，**iOS 27 列 = Safari 27.x**。表中「18.0」「26.0」「27.x」等版本号为 caniuse 的 iOS Safari 版本区间数据（ios_saf）与 WebKit 官方发布说明交叉核对后的结果。
> caniuse 的 iOS 版本数据在本次抓取中已包含 **18.x / 26.x / 27.x** 三档（见 [caniuse: backdrop-filter](https://caniuse.com/backdrop-filter) 的 ios_saf 序列），因此可直接用于本矩阵。

### 3.1 CSS 能力

| # | 能力 | iOS 18 | iOS 27 | 证据（来源） | 失败回退 |
|---|---|---|---|---|---|
| 1 | `backdrop-filter`（含 `-webkit-`） | ✅ | ✅ | iOS 18.0 起**无前缀**可用；9–17.7 需 `-webkit-` 前缀（caniuse 标记 y x）。[caniuse](https://caniuse.com/backdrop-filter) | 检测失败 → 退化为 0.92 不透明纯色 + 0.5px 分隔线 |
| 2 | `@supports` | ✅（iOS 9+） | ✅ | [caniuse](https://caniuse.com/css-featurequeries) | 无需回退；本身即检测手段 |
| 3 | `:has()` | ✅（15.4+） | ✅ | [caniuse](https://caniuse.com/css-has) | 用 JS 加 class 替代父选择 |
| 4 | `@container`（尺寸查询） | ✅（16.0+） | ✅ | [caniuse](https://caniuse.com/css-container-queries) | 退化为媒体查询 + 容器宽度 JS 标记 |
| 5 | `@container style()`（样式查询） | ◐（18.0+ 部分） | ◐ | [caniuse](https://caniuse.com/css-container-queries-style) 标记部分支持 | 用 class 变体替代 |
| 6 | `subgrid` | ✅（16.0+） | ✅ | [caniuse](https://caniuse.com/css-subgrid) | 退化为显式 grid 行高/嵌套 grid |
| 7 | `@property` | ✅（16.4+） | ✅ | [caniuse](https://caniuse.com/mdn-css_at-rules_property) | 退化为普通自定义属性（失去类型与动画） |
| 8 | `color-mix()` | ✅（16.2+） | ✅ | [caniuse](https://caniuse.com/mdn-css_types_color_color-mix) | 预生成静态色值作为 fallback 声明 |
| 9 | `oklch()` / `lab()` / `lch()` / `color()` | ✅（15.4+） | ✅ | [caniuse: oklch](https://caniuse.com/mdn-css_types_color_oklch)、[caniuse: color()](https://caniuse.com/css-color-function) | 先写 sRGB hex，再用 `@supports (color: oklch(0 0 0))` 覆盖 |
| 10 | `light-dark()` | ✅（17.5+） | ✅ | [caniuse](https://caniuse.com/mdn-css_types_color_light-dark) | 用 `@media (prefers-color-scheme)` 双写 |
| 11 | CSS 嵌套 | ✅（17.2+ 完整；16.5–17.1 部分） | ✅ | [caniuse](https://caniuse.com/css-nesting) | 构建期由 Vite/PostCSS 展开（本项目已有构建链） |
| 12 | `:focus-visible` | ✅（15.4+） | ✅ | [caniuse](https://caniuse.com/css-focus-visible)、[WebKit 15.4](https://webkit.org/blog/12445/new-webkit-features-in-safari-15-4/) | 用 `:focus` + JS 键盘检测降级 |
| 13 | `accent-color` | ◐（15.4–26.1 部分） | ✅（26.2+ 完整） | [caniuse](https://caniuse.com/mdn-css_properties_accent-color) | 自定义 checkbox/radio 外观（Appearance 重绘） |
| 14 | `scroll-behavior` | ✅（15.4+） | ✅ | [caniuse](https://caniuse.com/css-scroll-behavior) | JS `scrollTo({behavior})` 兜底 |

### 3.2 单位与视口

| # | 能力 | iOS 18 | iOS 27 | 证据（来源） | 失败回退 |
|---|---|---|---|---|---|
| 15 | `dvh` / `svh` / `lvh` | ✅（15.4+） | ✅ | [caniuse](https://caniuse.com/viewport-unit-variants)、[WebKit 15.4](https://webkit.org/blog/12445/new-webkit-features-in-safari-15-4/) | 退回 `100vh` + JS 监听 `visualViewport` 重算 |
| 16 | `env(safe-area-inset-*)` | ✅（iOS 11+） | ✅ | [WebKit：iPhone X](https://webkit.org/blog/7929/designing-websites-for-iphone-x/) | 固定 padding（不推荐）+ `max()` 兜底 |
| 17 | `viewport-fit=cover` | ✅（iOS 11+） | ✅ | 同上 | 不用 cover 则回到自动内缩（会失去全屏） |
| 18 | `100vh` 的历史问题 | ◐（可用但语义=最大视口） | ◐ | WebKit 15.4 原文解释 `svh/lvh/dvh` 正是为解决「移动端视口随滚动变化」的痛点：[WebKit 15.4](https://webkit.org/blog/12445/new-webkit-features-in-safari-15-4/) | 用 `100dvh` 替代；本项目 `.app-shell` 已用 `100dvh`（@@src/styles/base.css:1@@），`body` 仍有 `min-height:100vh`，建议统一 |

### 3.3 交互与媒体查询

| # | 能力 | iOS 18 | iOS 27 | 证据（来源） | 失败回退 |
|---|---|---|---|---|---|
| 19 | `overscroll-behavior` | ✅（16.0+） | ✅ | [caniuse](https://caniuse.com/css-overscroll-behavior) | 无（不支持时保留橡皮筋） |
| 20 | `touch-action` | ✅（13+） | ✅ | [caniuse](https://caniuse.com/css-touch-action) | JS 手势库拦截 `touchmove`（性能差，不推荐） |
| 21 | `-webkit-tap-highlight-color` | ✅（iOS 4+，仅 iOS 有意义） | ✅ | [caniuse](https://caniuse.com/mdn-css_properties_-webkit-tap-highlight-color) | 用 `:active` 自定义按压态 |
| 22 | `position: sticky` | ✅（8+，13+ 稳定） | ✅ | [caniuse](https://caniuse.com/css-sticky) | 退回 `position: fixed` + 占位块 |
| 23 | Scroll Snap | ✅（11+） | ✅ | [caniuse](https://caniuse.com/css-snappoints) | 无；退化为普通滚动 |
| 24 | `prefers-reduced-motion` | ✅（10.3+） | ✅ | [caniuse](https://caniuse.com/prefers-reduced-motion) | 默认不做大幅动画，按需增强 |
| 25 | `prefers-color-scheme` | ✅（13+） | ✅ | [caniuse](https://caniuse.com/prefers-color-scheme) | 手动主题开关 |
| 26 | `prefers-contrast` | ✅（14.5+） | ✅ | [caniuse](https://caniuse.com/mdn-css_at-rules_media_prefers-contrast) | 提供「高对比」手动开关 |
| 27 | `prefers-reduced-transparency` | ❌ | ❌（至 27.2 仍不支持） | [caniuse](https://caniuse.com/mdn-css_at-rules_media_prefers-reduced-transparency) | **只能**：应用内「降低透明度」开关 + 本地持久化偏好（见 §5.2） |

### 3.4 动画

| # | 能力 | iOS 18 | iOS 27 | 证据（来源） | 失败回退 |
|---|---|---|---|---|---|
| 28 | View Transitions（同文档） | ✅（18.0+） | ✅ | [caniuse](https://caniuse.com/view-transitions)、[WebKit 18.0](https://webkit.org/blog/15865/webkit-features-in-safari-18-0/) | 普通 CSS transition / 直接切换 |
| 29 | View Transitions（跨文档，`@view-transition`） | ✅（18.2+） | ✅ | [caniuse](https://caniuse.com/mdn-css_at-rules_view-transition)、[WebKit 18.2](https://webkit.org/blog/16301/webkit-features-in-safari-18-2/) | 同文档 VT 或全页刷新 |
| 30 | Scroll-driven animations（`animation-timeline`） | ❌ | ✅（26.0+） | [caniuse](https://caniuse.com/mdn-css_properties_animation-timeline)、[WebKit 26.0](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/) | IntersectionObserver + CSS transition |
| 31 | Web Animations API | ✅（13.4+） | ✅ | [caniuse](https://caniuse.com/web-animation) | CSS transition 兜底 |

### 3.5 表单与键盘

| # | 能力 | iOS 18 | iOS 27 | 证据（来源） | 失败回退 |
|---|---|---|---|---|---|
| 32 | `input` 字号 < 16px 触发聚焦缩放 | ◐（长期行为，**待真机验证**） | ◐（**待真机验证**） | 无官方文档可引（Apple 未在公开文档中承诺阈值）；本项目已按 16px 规避（@@src/views/RecordView.vue:169-170@@） | 输入控件 `font-size: 16px` 起（金额输入可只放大字号、压缩字重） |
| 33 | `visualViewport` API | ✅（13+） | ✅ | [caniuse](https://caniuse.com/mdn-api_window_visualviewport) | 用 `resize` + `scrollIntoView` 近似 |
| 34 | 键盘遮挡 fixed 元素 | ◐（**待真机验证**） | ◐（**待真机验证**） | 无权威文档；行为随 Safari 版本变化 | 键盘态改用 `position: sticky` + `padding-bottom: env(safe-area-inset-bottom)`；或用 `visualViewport.height` 动态定位 |
| 35 | `input[type=date]` 行为 | ✅（iOS 5+） | ✅ | [caniuse](https://caniuse.com/mdn-html_elements_input_type_date) | 自定义日历面板（避免依赖原生样式差异） |

### 3.6 PWA 与系统集成

| # | 能力 | iOS 18 | iOS 27 | 证据（来源） | 失败回退 |
|---|---|---|---|---|---|
| 36 | `<link rel="manifest">` | ✅（11.3+） | ✅ | [caniuse](https://caniuse.com/mdn-html_elements_link_rel_manifest) | `apple-mobile-web-app-*` meta 兜底 |
| 37 | manifest `display` / `icons` 的实际生效 | ◐ | ◐（行为已变，见 #39） | WebKit 26.0 原文：manifest 存在时其收益会进入体验，「若你在 manifest 里定义 icons，它们会被使用」[WebKit 26.0](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/) | 同时提供 `apple-touch-icon`（本项目已有 180×180） |
| 38 | `theme-color` meta | ✅（15+） | ◐（caniuse 标 26.0+ 不支持，**数据存疑，待验证**） | [caniuse](https://caniuse.com/meta-theme-color)：iOS 15–18.7 ✅、26.0–27.2 ❌ | 不依赖 theme-color 传递品牌色；用页面自身配色 + `color-scheme` |
| 39 | `apple-mobile-web-app-*` meta | ✅ | ✅（但已非必需） | [Apple: Configuring Web Applications](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html) | 保留无害；不要依赖它决定是否独立打开 |
| 40 | Add to Home Screen 的独立打开策略 | 需 manifest/meta 配置 | **默认所有站点以 Web App 打开**（用户可关闭） | WebKit 26.0 原文：「By default, every website added to the Home Screen opens as a web app…zero requirements for installability」[WebKit 26.0](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/) | 无回退；设计上必须假设「用户可能以 Web App 形态首次进入」 |
| 41 | standalone 下的状态栏 / 无浏览器 chrome | ✅ | ✅ | Apple 存档文档：`apple-mobile-web-app-status-bar-style`、standalone 下「只有状态栏」[Configuring Web Applications](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html) | 用 `env(safe-area-inset-top)` 自适应 |
| 42 | Service Worker | ✅（11.3+） | ✅ | [caniuse](https://caniuse.com/serviceworker) | 退化为纯在线（本项目不可接受，故不设回退） |
| 43 | Service Worker 更新/缓存策略 | ◐（无后台周期更新保证） | ◐ | 本项目用 `registerType:'prompt'` + 页面可见时 `update()`（@@src/App.vue:16-28@@） | 提供显式「检查更新」入口；启动时强制 `registration.update()` |
| 44 | Web Push | ◐（16.4+，**仅主屏幕 Web App**） | ◐ | [WebKit：Web Push for Web Apps](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)（2023-02-16，随 iOS/iPadOS 16.4 beta 1 发布）、[caniuse](https://caniuse.com/push-api) 标记 iOS 16.4+ 为部分支持 | 不做推送；账本类产品也不需要 |
| 45 | 存储配额 + ITP 7 天清理 | ◐（有例外，见右） | ◐ | ITP 原文：脚本可写存储在「7 天无用户交互」后删除；**但「添加到主屏幕的 Web App 不属于 Safari，有自己的天数计数器，预期不会删除第一方数据」**[WebKit: Full Third-Party Cookie Blocking](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/) | 引导「添加到主屏幕」+ `persist()` + 定期导出备份 |
| 46 | `navigator.storage.persist()` | ✅（15.2+） | ✅ | [caniuse](https://caniuse.com/mdn-api_storagemanager_persist) | 仍要保留导出备份（persist 不是保证） |
| 47 | `navigator.storage.estimate()` | ✅（17.0+） | ✅ | [caniuse](https://caniuse.com/mdn-api_storagemanager_estimate) | 不做容量提示 |
| 48 | Background Sync | ❌ | ❌ | [caniuse](https://caniuse.com/background-sync)（iOS 全版本不支持） | 打开 App 时补跑同步/清理任务 |
| 49 | 震动 / Haptics | ❌ | ❌ | [caniuse](https://caniuse.com/mdn-api_navigator_vibrate)（iOS 全版本不支持） | 用视觉 + `transform: scale(.97)` 的按压反馈替代 |

> **矩阵行数：49 行**（3.1 14 行 + 3.2 4 行 + 3.3 9 行 + 3.4 4 行 + 3.5 4 行 + 3.6 14 行）。

---

## 4. 降级策略表（设计决策 → 双实现 → 检测 → 回退）

| 设计决策 | iOS 18 实现 | iOS 27 实现 | 如何检测 | 失败回退 |
|---|---|---|---|---|
| **NavBar 材质** | `background: rgba(246,246,243,.92)` + 0.5px 底线；浅磨砂可选 | `backdrop-filter: blur(20px) saturate(160%)` + `background: color-mix(in srgb, var(--paper) 72%, transparent)` + 顶部高光 `inset 0 .5px 0 rgba(255,255,255,.5)` | `@supports ((-webkit-backdrop-filter: blur(1px)) or (backdrop-filter: blur(1px)))` | 不透明底色 + 分隔线（保证 AA 对比度） |
| **TabBar 材质 / 悬浮** | 贴底、不透明或轻磨砂、整宽、上边线 | 悬浮胶囊（左右内缩 12px、圆角 26px、底部留 `env(safe-area-inset-bottom)`）+ 轻模糊 + 投影 | `@supports`（同 NavBar）+ `@media (prefers-reduced-transparency)`（iOS 不支持，故改用应用内开关） | 回到贴底不透明 TabBar |
| **滚动边缘可读性** | 无（内容直接贴 bar） | 顶部渐变遮罩：`mask-image: linear-gradient(to bottom, transparent, #000 24px)` 或 bar 下方伪元素渐变 | 纯 CSS，无需检测 | 不加遮罩，靠 bar 自身对比度 |
| **页面转场** | 无 / 简易 `opacity` 过渡 | `document.startViewTransition`（同文档） | `'startViewTransition' in document` | 直接切换或 120ms `opacity` |
| **按压反馈** | `:active { background: var(--soft) }` | `:active { transform: scale(.97); transition: transform 120ms cubic-bezier(.34,1.56,.64,1) }`（触感不可用，见 #49） | 纯 CSS | 只保留背景色变化 |
| **玻璃浓度档位** | 固定 1.0（不透明） | token：`--glass-alpha: .72`（默认）/ `.92`（高对比）/ `.55`（可选超透明） | 应用内开关 + `matchMedia('(prefers-contrast: more)')` | 默认 .92 |
| **降低透明度偏好** | 无对应（系统设置不暴露给 CSS） | 同上：CSS `prefers-reduced-transparency` **不可用**（#27），只能应用内开关 | 无 CSS 检测；读 `localStorage` 的用户开关 | 默认走 .92 保守档 |
| **减少动效** | `@media (prefers-reduced-motion: reduce)` 全部动画降为 0.01ms | 同左 | 媒体查询 | 无动画 |
| **深/浅色** | `@media (prefers-color-scheme: dark)` 双套 token | 同左（可叠加 `light-dark()`，iOS 17.5+，#10） | 媒体查询 | 手动主题开关 |
| **字号/输入缩放** | 输入框 `font-size: 16px` 起 | 同左（`appearance: base-select` 自定义 select 时同样保持 16px） | 无检测，直接生效 | — |
| **安全区** | `padding: env(safe-area-inset-top) …` | 同左 + 悬浮 TabBar 额外 `max(12px, env(safe-area-inset-bottom))` | `env()` 在支持处生效，不支持返回 0 | 固定 16px 兜底 |
| **键盘期布局** | `visualViewport` 监听 + `scrollIntoView` | 同左；底部操作条改为 `position: sticky` | `'visualViewport' in window` | 输入框滚动到可视区 |
| **低端设备玻璃** | 关闭玻璃（不透明） | 关闭玻璃（不透明） | 应用内「省电/低性能」开关；不建议用 `navigator.hardwareConcurrency` 判断（不可靠） | 不透明 |

---

## 5. 专项分析

### 5.1 用 `backdrop-filter` 模拟 Liquid Glass 的性能代价（iPhone 12）

**已知事实**

- Apple 在 Liquid Glass 采纳指南里明确要求：**「克制使用」玻璃效果**；对自定义元素，「把多个 Liquid Glass 效果合并到一个容器里，有助于优化渲染性能，并让形状之间流畅变形」；并且要求「跨平台做性能测试」。来源：[Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass)
- iOS 18+ 的 `backdrop-filter` 无需前缀（#1），但这只说明「语法可用」，**不代表合成开销低**。

**工程推断（必须真机验证，R5）**

`backdrop-filter` 的开销大致随以下四项相乘增长：

1. **面积**：全屏 100dvh 的玻璃层 ≈ 390×844 ≈ 33 万 CSS px，@3x 后是 300 万物理像素级重采样。
2. **层数**：NavBar + TabBar + 卡片 + 弹层叠加时，每层都要对「其下方已合成的内容」重新采样。
3. **动态程度**：滚动/动画期间每帧都要重算；静止时 Safari 会缓存。
4. **blur 半径**：`blur(20px)` 比 `blur(8px)` 的采样核大得多。

**结论性建议（安全用量）**

| 用法 | 判定 | 理由 |
|---|---|---|
| 只用 2 个玻璃层：NavBar + TabBar | ✅ 安全 | 面积固定、不随内容增长、滚动时只重采样两次 |
| 玻璃层 + `position: sticky` 的**滚动容器内**卡片 | ⚠️ 谨慎 | 卡片进入/离开会触发合成层重建 |
| 全屏 `body` 玻璃背景 | ❌ 禁止 | 最大面积 + 每帧重采样，等价于「全屏玻璃化」，任务约束也已明令禁止 |
| 玻璃 + 大阴影 + 大圆角 + 渐变 多层叠加 | ❌ 禁止 | 阴影/圆角遮罩会额外产生离屏渲染 |
| 列表项各自 `backdrop-filter`（如每行透明卡片） | ❌ 禁止 | 层数是 O(n)，滚动必掉帧 |
| 玻璃层上再叠玻璃层（TabBar 上的浮动按钮） | ❌ 禁止 | 直接违背 HIG「不要层叠玻璃元素」 |

**验收方法（真机，iPhone 12）**：Safari 开发菜单 → 连接设备 → Web Inspector → Timeline 录制 10 秒滚动，目标 **≥ 55fps 且无长任务 > 50ms**；对照实验：临时把 `backdrop-filter` 注释掉重录，比较帧率差（若差异 > 8fps 则判定玻璃超预算）。

### 5.2 如何做「OS 能力分层」而不硬编码 iOS 版本号

**推荐做法（按优先级）**

1. **能力检测优先，坚持渐进增强**

```css
/* 默认：iOS 18 可用的基线（不依赖任何新特性） */
.navbar { background: var(--paper); border-bottom: .5px solid var(--line); }

/* iOS 18+ / iOS 27 都能进的增强层 */
@supports ((-webkit-backdrop-filter: blur(1px)) or (backdrop-filter: blur(1px))) {
  .navbar {
    background: color-mix(in srgb, var(--paper) 78%, transparent);
    -webkit-backdrop-filter: blur(20px) saturate(160%);
    backdrop-filter: blur(20px) saturate(160%);
  }
}
```
2. **用语义分档，不用版本分档**：定义 `--material-nav: solid | frosted | glass`，由「能力 + 用户偏好 + 性能档」三个输入决定最终值，而不是 `if (ios >= 26)`。
3. **JS 侧同样能力检测**：

```ts
const canBlur = CSS.supports('backdrop-filter', 'blur(1px)')
             || CSS.supports('-webkit-backdrop-filter', 'blur(1px)');
const canViewTransition = typeof document.startViewTransition === 'function';
const isStandalone = (navigator as any).standalone === true
  || window.matchMedia('(display-mode: standalone)').matches;
```
4. **用户偏好优先于系统偏好**：因为 `prefers-reduced-transparency` 在 iOS 不可用（#27），必须提供应用内开关并持久化，且**默认值取保守档**。

**反例（不要做）**

- ❌ 用 `/OS ([0-9]+)_/.exec(navigator.userAgent)` 解析版本后 `if (ios >= 26)` 决定是否用玻璃：
  - iPadOS 13+ 的 Safari 默认发送**桌面版 UA**（不含 `iPhone OS` 字样），识别必然失败（**推断，待验证 R6**）；
  - Safari 的 UA 冻结策略会逐步剥离子版本号；
  - 同一个 iOS 版本上，用户可能开了「降低透明度」，版本号无法表达这个差异。
- ❌ 用 `navigator.maxTouchPoints > 1` 判断 iOS：Mac 触控板/触屏设备会误判。
- ❌ 用 `CSS.supports('backdrop-filter','blur(1px)')` 判断「设备能不能跑得动」：能力 ≠ 性能。

### 5.3 iPhone 12 与现代 iPhone 的布局差异处理

| 维度 | 差异 | 处理策略 |
|---|---|---|
| 安全区 | 刘海机型 top inset 明显 > 0；Home Indicator 机型 bottom > 0；现代机型更宽 | 一律 `env(safe-area-inset-*)`；**不要**按机型写死。悬浮 TabBar 用 `bottom: max(8px, env(safe-area-inset-bottom))` |
| 视口高度 | 390×844 vs 402×874 vs 440×956；且 Safari 工具栏展开/收起会变 | 用 `100dvh`（本项目 `.app-shell` 已用）；关键操作按钮不要贴 `100lvh` 底部 |
| 单手可达区 | 大屏拇指自然覆盖区约在屏幕下半部（**经验值，待实测 R7**） | 主操作（记一笔）固定在 TabBar 上方的右下/居中；顶部只放低频操作（设置/切月） |
| TabBar 高度 | 悬浮形态需要上下留白，实际占用比 iOS 18 贴底形态更高 | token 化 `--tabbar-h`：iOS 18 档 49 + inset；iOS 27 档 56 + 12 + inset；页面 `padding-bottom` 由变量推导，不写死 100px |
| 键盘弹起 | 视口压缩、fixed 元素被顶飞 | 金额输入页用 sticky 底部操作条 + `scrollIntoView`；见 #34 |
| 横屏 | 安全区左右变大，刘海遮挡 | 若允许横屏，`padding-inline: max(16px, env(safe-area-inset-left))` |

> 现状提示：本项目 `.app-shell` 用 `padding: env(safe-area-inset-top) 22px calc(100px + env(safe-area-inset-bottom))`（@@src/styles/base.css:1@@）—— `100px` 是硬编码的 TabBar 预留高度，在悬浮 TabBar 档位下会不够，建议改为 `calc(var(--tabbar-h) + var(--tabbar-gap) + env(safe-area-inset-bottom))`。

---

## 6. 真机验收清单

> 设备：**iPhone 12（390×844，iOS 18 最新小版本）** + **现代 iPhone（≥402×874，iOS 27 最新小版本）**。
> 形态：**Safari 标签页** + **主屏幕 Web App（standalone）**。
> 每个组合都要跑以下 5 种系统设置：浅色 / 深色 / 降低透明度 / 增大字体（含更大辅助功能字号）/ 减弱动态效果。

### 6.1 布局与安全区（每组合必测）

- [ ] 顶部内容不被刘海/状态栏遮挡；底部不被 Home Indicator 遮挡。
- [ ] 悬浮 TabBar 与 Home Indicator 之间有 ≥ 8pt 视觉间距。
- [ ] 列表滚到底，最后一条不被 TabBar 遮住。
- [ ] Safari 工具栏收起/展开时，页面不出现「跳动」或双滚动条。
- [ ] 浅色/深色切换后，无「白字白底」「黑字黑底」（含 placeholder、禁用态、分隔线）。
- [ ] 增大字体后，金额、日期、分类名不截断、不重叠；不出现横向滚动。

### 6.2 材质与可读性

- [ ] NavBar 玻璃层下方滚动彩色内容时，标题与图标对比度仍 ≥ 4.5:1（用取色器实测）。
- [ ] 深色模式下玻璃层不发灰、不发白（`saturate` 过度会让深色偏蓝）。
- [ ] 开启「降低透明度」后（系统设置不支持 CSS 检测），应用内开关切到「高对比」档，玻璃变为不透明。
- [ ] 减弱动态效果开启时，无位移动画、无缩放动画，只剩 ≤120ms 的透明度变化。
- [ ] 键盘弹起时，金额输入框与「保存」按钮都可见（不遮挡）。
- [ ] 输入框聚焦瞬间**页面不缩放**（字号 < 16px 会触发，见 #32）。

### 6.3 交互与手感

- [ ] 所有可点击目标 ≥ 44×44pt（尤其 TabBar 图标、月份切换箭头）。**注**：44pt 是 Apple 长期的最小触控尺寸约定，本次未能抓到对应 HIG 原文，作为工程验收阈值执行。
- [ ] `:active` 按压反馈在 100–150ms 内出现，松手后回弹。
- [ ] 页面转场（若启用 View Transition）无闪烁、无内容跳动；关闭后切换仍自然。
- [ ] 单手模式下，右下主操作按钮可用拇指触达（不跨屏）。
- [ ] 长列表快速滚动无白屏、无明显掉帧（目标 ≥55fps）。

### 6.4 PWA 形态

- [ ] Safari 标签页与 standalone 两种形态下，安全区数值都正确。
- [ ] 首次联网加载后断网重开，应用壳与历史数据可用（SW 缓存）。
- [ ] 从主屏幕图标启动时，启动图/图标正确（本项目目前无 `apple-touch-startup-image`，会显示白屏——记录为已知限制）。
- [ ] 更新发布后，打开 App 能提示更新并成功切换（`registerType:'prompt'` 路径）。
- [ ] 存储：写入一周后仍能读到数据（验证 ITP 7 天规则在主屏幕 Web App 下不误删，见 #45）。
- [ ] `navigator.storage.persist()` 返回 `true`（若为 `false`，UI 上要提示「建议定期备份」）。

### 6.5 边界

- [ ] 横屏（若支持）安全区左右正确。
- [ ] 低电量模式 + 深色模式下的玻璃合成表现（仅记录，不做门禁）。
- [ ] 打开「减弱动态效果」+「降低透明度」+「增大字体」三重叠加，页面仍可用。

---

## 7. 待真机验证清单（回填用）

> 共 **14 条**。每条都给出验证方法，验证后把结果写回本节（不要改上面的矩阵结论，除非有新的官方来源）。

| ID | 待验证内容 | 验证方法 |
|---|---|---|
| R1 | iPhone 12 的真实逻辑尺寸与 safe-area 数值（375×812 vs 390×844） | 真机 Safari 打开一个内联页面，读 `innerWidth×innerHeight`；再读 `getComputedStyle` 里 `env()` 的实测值 |
| R2 | iOS 18 的 TabBar/NavBar 是否确为「贴底不透明/轻磨砂」 | iOS 18 真机与 iOS 27 真机同页面截图，比对 bar 下方内容是否可见 |
| R3 | iOS 27 默认玻璃档位比 iOS 26 更不透明（易读性修正） | 同一页面在 26/27 上截取 NavBar 同一点像素，比较 RGB 亮度 |
| R4 | iOS 27 是否有新的 SwiftUI glass API/变体 | 用 Xcode 27 SDK 自动补全 `Glass.` 枚举，或查 [SwiftUI Glass 文档](https://developer.apple.com/documentation/swiftui/glass) |
| R5 | iPhone 12 上 `backdrop-filter` 的帧率代价 | Web Inspector Timeline 录制滚动 10s，对比开启/关闭玻璃的 fps 与长任务数 |
| R6 | iPadOS/iOS 的 UA 是否已不含 `iPhone OS`（桌面 UA 伪装） | 真机打印 `navigator.userAgent` |
| R7 | 单手拇指自然可达区（不同屏高） | 用户测试：单手拿机，拇指不换手能否点到右下主按钮 |
| R8 | `input` 字号 < 16px 是否仍触发聚焦缩放 | 造一个 14px input 页面，聚焦前后读 `window.visualViewport.scale` |
| R9 | 键盘弹起时 fixed 底部条是否被顶飞 | 金额输入页聚焦，截图比对按钮位置 |
| R10 | `theme-color` 在 iOS 26/27 是否仍生效（caniuse 标记可疑） | 设置 light/dark 两个 theme-color，观察状态栏/浏览器 UI 是否变色 |
| R11 | standalone 下 `theme_color`/manifest 图标是否真的生效 | 主屏幕图标、启动背景色与 manifest 对比 |
| R12 | 系统「降低透明度」开启时，Safari 是否对页面 `backdrop-filter` 做降级 | 开关前后截图同一玻璃区域，比较模糊是否消失 |
| R13 | View Transition 在 120Hz ProMotion 机型上是否出现闪烁 | 连续切换 10 次月份/页面，录屏逐帧检查 |
| R14 | 应用内「降低透明度」开关的默认档是否被用户接受 | 5 人可用性测试：默认 .92 与 .72 两档，问「是否看得清」 |

---

## 8. 本项目落地建议（只给结论，不改代码）

1. **双呈现用「同一组件 + 材质变量」实现**，不要两套组件树：`--material-nav / --material-tabbar` 三个值 `solid | frosted | glass`，iOS 18 呈现锁 `solid/frosted`，iOS 27 呈现允许 `glass`。
2. **玻璃只给 2 个层**（NavBar、TabBar），内容层全部用标准材质 —— 与 HIG「不要在内容层用 Liquid Glass」一致，也是性能安全线。
3. **补齐 PWA 元信息**：`theme-color` 目前只有浅色值（@@index.html:6@@），建议补 `media="(prefers-color-scheme: dark)"` 版本；manifest 缺 `id`、`purpose: maskable`、`screenshots`（与 01-audit.md 的 S6 一致）。
4. **加 `navigator.storage.persist()` 与容量提示**：iOS 15.2+ 支持（#46），但 ITP 的 7 天规则对「非主屏幕」访问仍有效（#45），persist 是降低风险不是消除。
5. **应用内「降低透明度 / 高对比 / 减少动效」三个开关**必须做：iOS 的 `prefers-reduced-transparency` 不可检测（#27），`prefers-contrast` 可检测但覆盖不了这个场景。
6. **`100vh` 统一改 `100dvh`**：`body` 的 `min-height:100vh` 与 `.app-shell` 的 `100dvh` 混用会在 Safari 工具栏收放时产生 1 帧高度跳变。

---

## 9. 来源索引

**Apple 官方**
- [Safari 18 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-18-release-notes)（18.0 = 2024-09-16）
- [Safari Release Notes 索引](https://developer.apple.com/documentation/safari-release-notes)（含 26 / 27 系列）
- [Safari 26.0 Release Notes](https://developer.apple.com/documentation/safari-release-notes/safari-26-release-notes)
- [HIG Materials](https://developer.apple.com/design/human-interface-guidelines/materials)
- [HIG Tab bars](https://developer.apple.com/design/human-interface-guidelines/tab-bars)
- [HIG Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars)
- [Adopting Liquid Glass](https://developer.apple.com/documentation/technologyoverviews/adopting-liquid-glass)
- [Liquid Glass 概览](https://developer.apple.com/documentation/technologyoverviews/liquid-glass)
- [SwiftUI glassEffect(_:in:)（iOS 26.0+）](https://developer.apple.com/documentation/swiftui/view/glasseffect(_:in:))
- [iOS & iPadOS 27 Release Notes](https://developer.apple.com/documentation/ios-ipados-release-notes/ios-ipados-27-release-notes)
- [Apple 支持：关于 iOS 27 更新](https://support.apple.com/zh-cn/149076)
- [Configuring Web Applications（存档）](https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/SafariWebContent/ConfiguringWebApplications/ConfiguringWebApplications.html)

**WebKit 官方博客**
- [WebKit Features in Safari 18.0](https://webkit.org/blog/15865/webkit-features-in-safari-18-0/)
- [WebKit Features in Safari 18.2（跨文档 VT）](https://webkit.org/blog/16301/webkit-features-in-safari-18-2/)
- [WebKit Features in Safari 26.0（滚动驱动动画 / 安装策略变更）](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/)
- [WebKit Features for Safari 27.0](https://webkit.org/blog/18325/webkit-features-for-safari-27-0/)
- [News from WWDC26: WebKit in Safari 27 beta](https://webkit.org/blog/17967/news-from-wwdc26-webkit-in-safari-27-beta/)
- [New WebKit Features in Safari 15.4（dvh/svh/lvh）](https://webkit.org/blog/12445/new-webkit-features-in-safari-15-4/)
- [Designing Websites for iPhone X（safe-area-inset）](https://webkit.org/blog/7929/designing-websites-for-iphone-x/)
- [Web Push for Web Apps on iOS and iPadOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
- [Full Third-Party Cookie Blocking and More（ITP 7 天规则）](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/)
- [Two lines of cross-document view transitions](https://webkit.org/blog/16967/two-lines-of-cross-document-view-transitions-code-you-can-use-on-every-website-today/)

**caniuse（逐版本支持数据）**
- [backdrop-filter](https://caniuse.com/backdrop-filter)、[@supports](https://caniuse.com/css-featurequeries)、[:has()](https://caniuse.com/css-has)、[@container](https://caniuse.com/css-container-queries)、[style queries](https://caniuse.com/css-container-queries-style)、[subgrid](https://caniuse.com/css-subgrid)、[@property](https://caniuse.com/mdn-css_at-rules_property)、[color-mix()](https://caniuse.com/mdn-css_types_color_color-mix)、[oklch()](https://caniuse.com/mdn-css_types_color_oklch)、[light-dark()](https://caniuse.com/mdn-css_types_color_light-dark)、[nesting](https://caniuse.com/css-nesting)、[:focus-visible](https://caniuse.com/css-focus-visible)、[accent-color](https://caniuse.com/mdn-css_properties_accent-color)、[scroll-behavior](https://caniuse.com/css-scroll-behavior)
- [dvh/svh/lvh](https://caniuse.com/viewport-unit-variants)、[viewport units](https://caniuse.com/viewport-units)、[meta viewport](https://caniuse.com/mdn-html_elements_meta_name_viewport)
- [overscroll-behavior](https://caniuse.com/css-overscroll-behavior)、[touch-action](https://caniuse.com/css-touch-action)、[tap-highlight](https://caniuse.com/mdn-css_properties_-webkit-tap-highlight-color)、[sticky](https://caniuse.com/css-sticky)、[scroll snap](https://caniuse.com/css-snappoints)、[reduced-motion](https://caniuse.com/prefers-reduced-motion)、[color-scheme](https://caniuse.com/prefers-color-scheme)、[prefers-contrast](https://caniuse.com/mdn-css_at-rules_media_prefers-contrast)、[prefers-reduced-transparency](https://caniuse.com/mdn-css_at-rules_media_prefers-reduced-transparency)
- [view-transitions](https://caniuse.com/view-transitions)、[@view-transition](https://caniuse.com/mdn-css_at-rules_view-transition)、[animation-timeline](https://caniuse.com/mdn-css_properties_animation-timeline)、[Web Animations](https://caniuse.com/web-animation)
- [date input](https://caniuse.com/mdn-html_elements_input_type_date)、[visualViewport](https://caniuse.com/mdn-api_window_visualviewport)
- [Service Worker](https://caniuse.com/serviceworker)、[Push API](https://caniuse.com/push-api)、[manifest link](https://caniuse.com/mdn-html_elements_link_rel_manifest)、[theme-color](https://caniuse.com/meta-theme-color)、[persist()](https://caniuse.com/mdn-api_storagemanager_persist)、[estimate()](https://caniuse.com/mdn-api_storagemanager_estimate)、[Background Sync](https://caniuse.com/background-sync)、[Vibration](https://caniuse.com/mdn-api_navigator_vibrate)

---

## 10. 统计

- 能力矩阵：**49 行**（§3.1–§3.6）。
- 降级策略表：**13 行**（§4）。
- 待真机验证：**14 条**（§7，R1–R14）。
- 明确写「资料不足」的位置：**3 处**（§2.3：iOS 27 glass API、HIG 27 新增章节、iOS 27 第三方 tinted 策略）。
