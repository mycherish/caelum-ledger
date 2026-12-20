# 云岫账本 · 功能扩展进度

执行依据为 [已审核的技术方案](feature-expansion-plan.md)。各阶段独立交付，验收后需另行授权下一阶段。

| 阶段 | 内容 | 状态 |
| --- | --- | --- |
| Phase 0 | 技术审计及方案审核 | 已完成 |
| Phase 1 | 分类管理及图标选择 | 已开发，待人工验收 |
| Phase 1.1 | 分类管理与恢复缺陷修复 | 已开发，待人工验收 |
| Phase 1.2 | 分类编辑页启用开关微调 | 已开发，待人工验收 |
| 分类图标升级 | 全应用线性 SVG | 已开发，待人工验收 |
| Phase 2 | 人情往来及礼金分类、记账表单布局 | 已开发，待人工验收 |
| Phase 2.1 | 分类身份、迁移与恢复安全、项目推荐交互 | 已开发，待人工验收 |
| Phase 2.2-A | 恢复一致性、诊断备份、账本完整性 | 第三轮已开发，待人工验收 |
| Phase 2.2-B | 跨页面草稿、恢复同步、过期编辑防护 | 已开发，待人工验收 |
| Phase 2.2-C | 历史来源标记与跨版本分类兼容 | 已开发，待人工验收 |
| Phase 3 | 可选借贷管理 | 已开发，待人工验收 |

## Phase 0

审计基线 main / 83cee2a。原有 Dexie v4、JSON v3、五张表。已完成代码审计和产品决策，规划文件在 docs/development/。本轮授权范围仅为文档和 Phase 1。保护已有 .gitignore 修改和 diagnostics/phase-1.4.4b/。审计阶段未执行迁移。

## 后续记录要求

每次交付追加完成内容、修改文件、数据库和备份版本、测试与构建、Git 提交、待处理问题及人工验收状态。记录真实执行范围，区分模拟测试和真机验证。

## Phase 1 · 已开发，待人工验收

- 本地提交与本记录同一提交，标题为 `feat: 支持收支分类管理及自定义图标选择`。基线为 83cee2a。可用 `git log -1 --format='%h %s' --diff-filter=A -- docs/development/feature-expansion-progress.md` 定位该提交。不推送、不部署。
- 设置 → 账本管理 → 分类管理。在单个弹窗中切换收支、新建、编辑、切换自定义分类启用状态并保存。默认分类按内置 ID 识别，只能换图标。未保存更改可取消或继续编辑。
- 本地 5 组共 43 个单字，选中标记、预览和读屏名称。新名称去首尾空白后 1～12 字符，同类型按 NFKC 和小写比较，包含停用项。旧名称和目录外图标不强制重写。
- 分类事务内查重并防止过期编辑覆盖。停用后旧账可保留该分类，新增交易不能使用停用分类。自定义 UUID 不改变默认记账首选分类。账本、筛选、排行和记账共用图标，退款行保留“退”。
- Dexie v4、JSON v3、原 17 个内置分类均保持不变。无版本变更或用户库迁移，未更改交易模型、退款仓储、备份和 CSV 格式。Phase 2、3 未开发。

### 文件清单

| 范围 | 新增 | 修改 |
| --- | --- | --- |
| 文档 | docs/development/feature-expansion-plan.md、docs/development/feature-expansion-progress.md | 无 |
| 规则与存储 | src/domain/category-icons.ts、src/domain/category.ts | src/repositories/ledger.ts |
| 分类界面 | src/components/CategoryManager.vue、src/components/CategoryIcon.vue、src/components/CategoryIconPicker.vue | src/views/SettingsView.vue、src/components/BottomSheet.vue |
| 记账与展示 | 无 | src/components/RecordSheet.vue、src/components/RecordFormFields.vue、src/components/TransactionRow.vue、src/views/LedgerView.vue、src/views/StatisticsView.vue |
| 测试 | tests/unit/category.test.ts、tests/unit/category-manager.test.ts | tests/unit/mobile-ui-polish.test.ts 新增第五组设置卡片的约束，并单独验证原数据管理四行仍在同一卡片 |

### 验证记录

| 检查 | 结果 |
| --- | --- |
| 开发前 | 42 文件、419 用例全部通过，vue-tsc 和生产构建通过 |
| 开发后 | 44 文件、439 用例全部通过，含新增 20 例。node_modules/.bin/vue-tsc -b --force 通过，npm run build 输出到独立临时目录，生成 Service Worker，预缓存 12 项 |
| 格式与检查 | 使用项目外临时工具，未修改依赖。Prettier 3.8.1 已格式化并检查所有新增代码和测试及 ledger.ts。Oxlint 1.76.0 启用 Vue 插件，16 个变动代码和测试文件，零诊断 |
| 数据隔离 | fake-indexeddb 构造记录，验证并发同名、过期编辑、写入回滚、启停、原账及跨月退款关联、JSON v1/v2/v3 历史图标及新分类往返。收支、退款、统计、CSV 回归通过 |
| 界面 | Vue Test Utils + happy-dom 覆盖表单、未保存确认、错误重试、路由和跨页面图标。独立无头 Chrome 在 320、375、390、430、1100px 检查触控、横向溢出及刷新，含 390px 暗色。生产预览通过本机回环地址加载，确认 Service Worker 控制页面后断网，新增收支分类、切换启用、改默认图标及刷新重开通过。仅使用合成数据 |

中间回归发现分类校验抢先返回，已恢复退款校验优先级，保留原断言。未连接真实账本、未做线上验证。

### 待验收

- [ ] iPhone Safari 与主屏幕 PWA 各检查一次列表、长名称、图标选中、输入法、安全区、滚动及取消返回。用 VoiceOver 确认分组、选中和开关状态。
- [ ] 在隔离验收账本创建两个方向同名分类，同方向重复应被拒绝。修改默认图标和自定义名称，在记账、列表、筛选和统计核对。
- [ ] 用合成账单及退款验证停用后新单不可选、旧单仍可查看，恢复后重新可选。仅在隔离环境用测试 JSON 做覆盖恢复。
- [ ] 后续获准发布后验证 HTTPS 安装、更新提示、断网关闭后重开及数据持久化。当前仅为本地交付。

人工验收未完成。等待用户验收和明确授权，禁止自动进入 Phase 2 或 Phase 3。

## Phase 1.1 · 基线 7d640ed

- 开发前重跑 44 文件、439 例通过。保护文件 SHA-256 与审查基线一致。
- H01 设置预览浅引用，递归复制设置，页面往返及末表失败回滚。定向测试及差异检查通过。
- M01+L01 去除不可见字符、规范空白与 NFC，统一恢复查重，按字素限制名称。定向测试及差异检查通过。
- M02 精确名称优先，流水 ID 与导入来源先于签名匹配，重映射不重复追加。定向测试及差异检查通过。
- M03 按方向和源名称映射，限制候选方向，混合交通与旧无方向收入验证。定向测试及差异检查通过。
- M04 Dexie liveQuery 同步列表，前台、保存和冲突后重新订阅，隔离编辑快照。定向测试及差异检查通过。
- M05 确认语义、取消与继续焦点、放弃返回原行或新增。定向测试及差异检查通过。
- L02 分类名称错误单独重算，保留数据库和过期编辑错误。定向测试及差异检查通过。
- L03 历史图标按首个可见字素展示，编辑显示原值，JSON 和改名保留原串。定向测试及差异检查通过。
- L04 固定保存操作区同步图标，放弃后重置。定向测试及差异检查通过。

### Phase 1.1 交付记录

- 涉及文件为 docs/development/feature-expansion-plan.md、docs/development/feature-expansion-progress.md、src/components/CategoryManager.vue、src/domain/category.ts、src/domain/category-icons.ts、src/domain/graphemes.ts（新增）、src/domain/csv-import.ts、src/services/backup.ts、src/views/SettingsView.vue、src/views/ImportView.vue。
- 测试文件为 tests/unit/settings-recovery.test.ts（新增）、tests/unit/category.test.ts、tests/unit/category-manager.test.ts、tests/unit/csv-import.test.ts、tests/unit/csv-import-commit.test.ts。旧 CSV 测试改用带方向的映射键，保留原断言目的和全部用例。
- 全量 45 文件、472 例通过，新增 33 例，含字素兼容回退、别名导入后创建同名分类。vue-tsc 强制检查、生产构建通过，空目录生成 sw.js 和 Workbox，预缓存 12 项。Oxlint 1.76.0 启用 Vue 插件检查 13 个代码与测试文件，零诊断。Prettier 3.8.1 检查分类相关文件、设置恢复测试及新增 CSV 提交测试段，保留旧文件其他区域排版。
- fake-indexeddb 与隔离 Chrome 只使用合成数据。设置页挂载测试比较交易、退款、分类和设置，模拟最后一表写入失败并核对回滚。浏览器恢复 JSON v1/v2/v3，验证旧图标、跨月退款和七类设置。混合收支交通导入两笔，重复预览零新增。双标签同名竞争仅一次成功，两边分别新增后各有 14 个支出分类，停用同步，图标冲突保留草稿，放弃后显示最新值。
- 浏览器模拟 320、375、390、430px 深浅色，43 个图标最小 45×44px，末组选择后底部预览可见，无横向溢出。模拟 VisualViewport 收缩，检查键盘焦点往返。四种手机宽度和 1100px 在 Service Worker 控制后断网，验证新增、切换启用、修改默认图标及刷新。
- 主库仍为 v4，JSON v3，17 个内置分类。无迁移、无模型改动。与本记录同次本地提交，使用 git log -1 --grep='fix: harden category management and data recovery' 定位。未推送。
- 待人工验收 iPhone Safari、主屏幕 PWA 的中文输入法、滚动、安全区、前后台恢复和离线冷启动，以及 VoiceOver 的确认、焦点和选中反馈。未授权启动 Phase 2 或 Phase 3。

## Phase 1.2 · 分类启用开关

- 基线 f5542b9。本地提交 `style: refine category availability switch`，不推送。仅调整 src/components/CategoryManager.vue 的局部样式及本记录。保留原生复选框、开关语义、整行触摸和草稿逻辑。Dexie v4、JSON v3 不变。
- 轨道 48×28px，白色滑块 24px，内边距 2px，触摸区 48×44px。开启使用品牌填充色，关闭使用主题分隔线强调色。滑动与底色过渡 200ms，减少动态效果时为 0ms。
- 全量 Vitest 45 文件、472 例通过。vue-tsc、组件 Oxlint 和 Prettier 检查通过。生产构建成功，Service Worker 预缓存 12 项。
- 隔离 WebKit 和 Chrome 模拟 iPhone 12（390×844，3 倍像素），深浅色开关、触摸区对角边缘、空格键与焦点环、放弃修改、保存刷新、恢复启用和减少动态效果均通过。WebKit 连续七次触摸逐次切换，最终位置正确。无障碍树包含“启用分类”及选中状态。已留存四张 WebKit 截图，未提交截图。
- 待人工验收 iPhone 12 真机 Safari 和主屏幕 PWA 的触感、动效及 VoiceOver 状态朗读。

## 分类图标升级 · SVG

基线 main / 3e50519。本地提交 `feat: render category icons as offline Lucide SVGs`，不推送。本轮以 SVG 取代 Phase 1 的单字显示和 Phase 1.1 的首字素降级显示。保留 Phase 1.2 启用开关样式，不新增分类。

### 数据流与兼容

- src/domain/types.ts 的 Category.icon 仍为字符串。src/domain/categories.ts 中原 17 项、src/repositories/db.ts 的 v4 及 src/services/backup.ts 的 v3 均未变动。无迁移。JSON v1/v2/v3 恢复仍验证非空字符串，导出原值。历史名称、分类 ID、账单和退款引用不变。
- src/domain/category-icons.ts 按旧值或 ID 解析同一选项。src/domain/category.ts 和 src/repositories/ledger.ts 沿用原有保存限制，目录只允许新 ID，原分类可以原样保留旧值。改名、停用和恢复不转换图标。新增默认 ellipsis，编辑已有分类仅主动选择并保存后写入新 ID。
- src/components/CategoryIcon.vue 使用显式导入和完整类型映射，统一 24×24、描边 1.8、currentColor。未知值显示 CircleQuestionMark，原值只在编辑提示中以纯文本保留。src/components/TransactionRow.vue 的退款显示 Undo2，保留原文字说明和账务逻辑。
- src/components/CategoryIconPicker.vue 复用统一组件，五组共 43 个图形，语义名称、选中勾和 aria-pressed。src/components/CategoryManager.vue 负责列表、上下预览和草稿。src/components/RecordSheet.vue 通过 src/components/RecordFormFields.vue 展示记账分类，选中卡片改为柔和绿底。src/views/LedgerView.vue 的明细和筛选、src/views/StatisticsView.vue 的排行复用相同组件。
- 项目原无 Lucide。npm 已弃用 lucide-vue-next 1.0.0，采用推荐的 @lucide/vue 1.94.0，兼容现有 Vue 3.5.47。package.json、package-lock.json 固定版本，public/lucide-license.txt 随站点分发。无需远程图标请求。生产主脚本 gzip 从 131.24 kB 增至 139.42 kB。

### 新旧图标对照

| 旧值 | 语义 | 新 ID | Vue 导出 |
| --- | --- | --- | --- |
| 餐 | 餐饮 | `utensils` | Utensils |
| 食 | 食品 | `apple` | Apple |
| 饮 | 饮品 | `coffee` | Coffee |
| 行 | 交通 | `car-front` | CarFront |
| 购 | 购物 | `shopping-bag` | ShoppingBag |
| 住 | 居住 | `house` | House |
| 用 | 日用 | `shopping-basket` | ShoppingBasket |
| 衣 | 服饰 | `shirt` | Shirt |
| 车 | 汽车 | `car` | Car |
| 电 | 手机 | `smartphone` | Smartphone |
| 家 | 家庭 | `house-plus` | HousePlus |
| 孩 | 孩子 | `baby` | Baby |
| 宠 | 宠物 | `paw-print` | PawPrint |
| 医 | 医疗 | `heart-pulse` | HeartPulse |
| 药 | 药品 | `pill` | Pill |
| 护 | 护理 | `heart` | Heart |
| 健 | 健身 | `dumbbell` | Dumbbell |
| 养 | 养生 | `leaf` | Leaf |
| 工 | 工作 | `briefcase-business` | BriefcaseBusiness |
| 学 | 学习 | `graduation-cap` | GraduationCap |
| 书 | 书籍 | `book-open` | BookOpen |
| 课 | 课程 | `book-marked` | BookMarked |
| 数 | 数码 | `laptop` | Laptop |
| 讯 | 通讯 | `phone` | Phone |
| 网 | 网络 | `wifi` | Wifi |
| 办 | 办公 | `printer` | Printer |
| 娱 | 娱乐 | `gamepad-2` | Gamepad2 |
| 旅 | 旅行 | `plane` | Plane |
| 游 | 游玩 | `ferris-wheel` | FerrisWheel |
| 影 | 电影 | `clapperboard` | Clapperboard |
| 音 | 音乐 | `music` | Music |
| 友 | 朋友 | `users` | Users |
| 情 | 人情 | `hand-heart` | HandHeart |
| 礼 | 礼物 | `gift` | Gift |
| 薪 | 工资 | `wallet` | Wallet |
| 奖 | 奖金 | `trophy` | Trophy |
| 兼 | 兼职 | `briefcase` | Briefcase |
| 理 | 理财 | `chart-no-axes-combined` | ChartNoAxesCombined |
| 收 | 收入 | `banknote` | Banknote |
| 金 | 储蓄 | `piggy-bank` | PiggyBank |
| 福 | 福利 | `badge-percent` | BadgePercent |
| 杂 | 杂项 | `shapes` | Shapes |
| 其 | 其他 | `ellipsis` | Ellipsis |

### 测试与交付

- 新增 tests/unit/category-icons.test.ts，更新 tests/unit/category-manager.test.ts、tests/unit/category.test.ts、tests/unit/record-modal.test.ts。tests/unit/csv-import-commit.test.ts 仅调整新建分类的测试输入，CSV 业务无变动。
- 全量 46 文件、481 例通过。覆盖 43 种图形唯一性、语义选中、移动端主题样式、旧值只读映射、取消、启停、v1/v2/v3 恢复及混合 v3 往返、跨页面实际 SVG 和退款箭头。vue-tsc、Oxlint、Prettier 核心变更检查通过，生产构建生成 Service Worker，预缓存 12 项。
- 用隔离合成账本验证 WebKit 320/375/390/430px 深浅色选择、键盘、预览及无横向溢出。WebKit 和 Chrome 390×844 验证分类管理、新增、编辑、选择器、账本、筛选、统计、记账表单，Chrome 在 Service Worker 控制后断网验证账本、筛选、统计和记账。截图保存在仓库外。
- 待用户在 iPhone 12 Safari 与主屏幕 PWA 验收实际触摸、滚动和 VoiceOver 朗读。尚未部署，未启动 Phase 2 或 Phase 3。

## Phase 2 · 人情往来、礼金和记账表单（待人工验收）

基线 main / 6296b84，原 46 文件、481 例全绿。与本记录同一提交，标题为 `feat: 新增人情往来及礼金分类并优化记账表单`，用 `git log -1 --format='%H %s' --diff-filter=A -- tests/unit/schema-migration-v5.test.ts` 定位。本轮仅本地交付，未推送、未部署、未启动 Phase 3。

### 实现及数据边界

- 支出人情往来（expense-12，hand-heart，排序 12）、收入礼金（income-5，gift，排序 5），使用现有单层分类和备注。保留原 17 项的 ID、名称、顺序和图标。
- Dexie 数据库版本 v5，保留五表和索引。v3 升级固定历史 17 项及原有「日用」改名规则。v5 在升级事务中只追加缺失项，空分类表按首次初始化补齐 19 项。初始化的计数与写入在同一事务内。
- 同方向按分类管理的规范化名称判重，含停用项。异方向不互斥。新 ID 已被其他名称或方向占用时保留原记录和编辑能力，在分类管理与恢复预览提示。不同 ID 的同名自定义分类仍保留自定义身份。
- JSON 仍为 v3。恢复先校验原始引用，再按同一规则计算补齐项，在既有四表恢复事务中写入。确认页分开显示备份数和补齐数。未改变交易、退款、CSV 和统计模型或计算方式。回退应用代码无法自动降级 IndexedDB，升级之前建议导出备份。
- 表单顺序为项目及其推荐、同一行的原生日期和时间控件、备注。保留时间清除、可选时间和未保存确认。退款表单保持独立纵向布局及日期约束。

### 文件

- 分类与持久化涉及 src/domain/categories.ts、src/domain/category.ts、src/repositories/db.ts、src/services/backup.ts。
- 界面涉及 src/components/RecordFormFields.vue、src/components/CategoryManager.vue、src/views/SettingsView.vue。
- 新增 tests/unit/schema-migration-v5.test.ts。更新 tests/unit/ 下的 schema-migration-v1.test.ts、schema-migration.test.ts、backup.test.ts、settings-recovery.test.ts、category.test.ts、category-manager.test.ts、ledger.test.ts、refund.test.ts、birthday-video-repository.test.ts、csv-import-commit.test.ts、record-modal.test.ts、record-sheet.test.ts。
- 同步 docs/development/feature-expansion-plan.md 和本文件。未纳入工作区已有的 .gitignore 和 diagnostics/phase-1.4.4b/，截图和构建物保存在仓库外。

### 验证及待验收项

- npm test 通过 47 文件、498 例，比基线新增 17 例。覆盖 v1～v4 升 v5、同名与 ID 冲突、重开、注入升级失败后按 v4 重开再升级、JSON v1～v3 恢复与往返、设置页预览、错误引用拒绝、CSV 导入导出防重、跨月退款、统计与表单保存取消。
- vue-tsc -b --force 和生产构建通过。PWA 生成 sw.js，干净输出目录预缓存 12 项。Oxlint 检查 20 个变更代码和测试文件无告警，src 与 tests 全量检查有 6 条原有生日测试未使用变量告警。Prettier 3.8.1 按单引号、无分号、120 列和尾逗号检查，变更行与格式化输出比对无差异。整文件检查仍有 12 个基线文件格式不一致，未批量重排无关代码。
- 隔离合成账本在 WebKit 和 Chrome 原生 IndexedDB 完成 v4 升 v5 后刷新，核对停用同名项、已改分类、原交易和跨月退款。WebKit 320×568、375×812、390×844、430×932 和 Chrome 390×844、1280×900 验证浅色支出和深色收入、新分类 SVG、并排控件、清除、保存、编辑回填、取消、分类筛选及支出排行。390 宽模拟 VisualViewport 收缩及恢复。Chrome 在 Service Worker 控制后断网重新打开记账页成功。
- 等待 iPhone Safari 和主屏幕 PWA 实机验收原生选择器、中文输入法、滚动与数字键盘切换、安全区及离线冷启动。自动化未使用真实用户库。

## Phase 2.1 · 独立审查修复（已开发，待人工验收）

基线 `46c78d81b71c171a837807483f07a974ab3fdbfe`。本地独立提交标题为 `fix: 保护默认分类与跨版本恢复并稳定记账表单交互`，可用 `git log -1 --format=%H --grep='保护默认分类与跨版本恢复'` 定位。未推送、未部署，未启动 Phase 3。

| 问题 | 实现与验证 |
| --- | --- |
| H01 | 新增默认项带可选来源，旧数据无标记保留编辑能力。受控恢复停用默认项，重名时拒绝，成功后收起开关。旧版页面停用后新版恢复实测通过 |
| H02 | 升级、重开和补齐避免接管孤立分类 ID，检查关联退款并提示。首条 IndexedDB 请求成功后主动中止，回滚至 v4 原数据，再次升级正常 |
| M01 | v4 旧页面恢复 17 项，v5 页面运行中和重开均为 19 项，未保存分类草稿仍在。修复版遇更高版本停止写入，已加载的无保护旧脚本无法被追溯阻止 |
| M02 | 同名改名释放名称后同事务补齐。验证停用分类、未知图标、排序、退款、完整 JSON 往返、注入写入失败及重试 |
| M03 | 指针按住 250ms 清除时间按钮位置稳定，时间清空，取消按压能释放布局 |
| L01 | 项目与推荐同一焦点范围。Chromium 内部 Tab 后到日期收起，WebKit 默认跳过按钮时也收起，另验证聚焦后 Enter 和鼠标选择 |

- 业务文件为 src/App.vue、src/main.ts、src/components/CategoryManager.vue、src/components/RecordFormFields.vue、src/domain/category.ts、src/domain/types.ts、src/repositories/db.ts、src/repositories/ledger.ts、src/services/backup.ts。Category 增加可选来源，无新表、索引及版本升级。保留 Dexie v5、JSON v3、19 项定义、交易、退款、CSV 和生日视频机制。
- 自动化变更为 tests/unit/category-manager.test.ts、tests/unit/schema-migration-v5.test.ts、tests/unit/record-sheet.test.ts 及 tests/browser/category-versions.cjs、tests/browser/record-project.cjs。文档为 docs/development/feature-expansion-plan.md、docs/development/feature-expansion-progress.md。
- 全量 Vitest 47 文件 512 项通过，较基线增加 14 项。vue-tsc 强制检查通过。Oxlint Vue 插件检查 14 个业务及测试文件，无诊断。Prettier 3.8.1 校验本次变更行通过，整文件检查与基线相同的 6 个文件仍有旧格式差异，未整体重排。
- 生产构建通过，Service Worker 预缓存 12 项，作用域 /caelum-ledger/。Chromium 390px 离线刷新通过。两引擎 320、375、390、430px 明暗主题共 16 组交互通过。使用模拟 VisualViewport 缩小 273px 验证备注、数字键盘和保存区，另测 Chromium 桌面。跨版本用两个独立构建，同源页面禁用 SW，数据均为隔离合成数据。
- 待人工验收 iPhone Safari 和主屏幕 PWA 的原生日期与时间、触摸长按、中文输入法、键盘和安全区、VoiceOver、应用升级前后台切换及离线冷启动。保留原有 .gitignore 与 diagnostics/phase-1.4.4b/ 三文件。

## Phase 2.2-A · 数据安全加固（已开发，待人工验收）

基线为 `d0b66786b4c3e60537079ae6a4984060233efb76`。本阶段只处理 R-C01、R-H02 和 R-M01，不启动 Phase 2.2-B、Phase 2.2-C 或 Phase 3，不推送和部署。

### 实现内容

- R-C01：新增 `src/services/ledger-snapshot.ts`，在同一 Dexie 读事务读取 transactions、refunds、categories、settings，并以排序后的完整 JSON 内容生成快照令牌。`src/services/backup.ts` 的恢复写事务在任何 `clear()` 前重读四张表并比较令牌。新增、修改、删除记录以及数量不变的内容变化都会中止恢复，事务写入失败仍整体回滚。
- R-H02：标准 `createBackup()` 先执行完整账本关联检查，再通过现有 JSON v3 校验。发现异常时抛出 `BackupIntegrityError`，设置页显示“导出诊断备份”入口。新增 `createDiagnosticBackup()`，保留四张表原始数据，带 `restorable: false` 和 `integrityIssues`，普通恢复流程拒绝该格式。
- R-M01：新增 `src/domain/ledger-integrity.ts`，检查交易引用缺失分类、收支类型不一致、孤立退款、退款关联收入、累计退款超额及其他退款约束。`src/repositories/db.ts` 在 v5 升级和运行期补齐分类时使用同一事务快照，只有新增的两个默认 ID 存在历史交易引用时阻止自动补入，原有默认分类和历史账务不被改写。

### 修改文件

- 业务代码：`src/domain/ledger-integrity.ts`、`src/services/ledger-snapshot.ts`、`src/repositories/db.ts`、`src/services/backup.ts`、`src/views/SettingsView.vue`。
- 测试：`tests/unit/backup-consistency.test.ts`、`tests/unit/settings-recovery.test.ts`、`tests/unit/mobile-ui-polish.test.ts`。
- 文档：`docs/development/feature-expansion-plan.md`、`docs/development/feature-expansion-progress.md`。

### 数据与兼容边界

- Dexie 仍为 v5，JSON Schema 仍为 v3，仍为原有 19 个默认分类和五张 IndexedDB 表。没有新增表，没有修改 Transaction、Refund 或 CSV 格式。
- 快照冲突只阻止本次覆盖恢复，不清除、不修改当前四张表。标准备份遇到异常时不再生成可直接恢复文件，诊断文件保留原始数据供人工核查，不会自动删除或重新归类。
- 空分类表从旧版本打开时仍补齐原有 17 项和两个新增项。若新增默认分类 ID 已被历史交易引用，则保留孤立引用并提示，不把它静默解释为新默认分类。

### 验证记录

| 检查 | 结果 |
| --- | --- |
| 全量 Vitest | 48 个文件、528 个用例通过 |
| 定向数据安全测试 | 快照变化八类场景、四表整体回滚、标准备份拒绝、诊断备份四表保留、设置页实际恢复入口均通过 |
| TypeScript | `npx vue-tsc -b --force` 通过 |
| Oxlint | Vue 插件全量检查无错误，保留 6 条既有生日测试未使用变量警告 |
| Prettier | 项目外工具已运行。新增文件格式检查通过，历史文件整文件检查仍存在基线排版差异，未批量重排无关代码 |
| 数据隔离 | 仅使用 fake-indexeddb、Vue 挂载测试和合成记录，未使用真实用户账本 |

### 待人工验收

- [ ] 在隔离浏览器中打开设置页，预览恢复文件后分别从另一页面新增、修改、删除交易、退款、分类和设置，确认恢复对话框中止且四表不变。
- [ ] 使用 Chromium 和 WebKit 在 320、375、390、430px 检查标准备份失败提示、诊断备份下载和恢复入口布局。暗色模式一并核对。
- [ ] 在 iPhone Safari 和主屏幕 PWA 中验证文件选择、下载、恢复冲突提示和离线状态。自动化结果不替代真机验收。

本阶段完成后等待人工验收，禁止自动进入 Phase 2.2-B、Phase 2.2-C 或 Phase 3。

## Phase 2.2-A · 第二轮修复（已开发，待人工验收）

修复基线为 `43ef658e26744187b571aef36c9cf1be37943f9f`，其父提交为 `d0b66786b4c3e60537079ae6a4984060233efb76`。独立提交标题为 `fix: 加固账本快照比较、诊断备份和退款完整性检查`，可用 `git log -1 --format=%H --grep=加固账本快照比较` 查询。仅本地交付，未推送、未部署。

| 编号 | 已完成内容 | 回归证据 |
| --- | --- | --- |
| A-H01 | 稳定字段顺序，区分数值、类型、空洞、引用和二进制视图。无法比较时拒绝恢复 | 特殊值冲突、对象键顺序和四表增删改，冲突均零清表 |
| A-H02 | 四表读事务独立于令牌生成，诊断采用普通 JSON 或逐行引用图，保留禁止恢复标记 | 两种引擎实际下载并读回四表，核对循环、共享引用、日期、特殊数字、大整数、Map、Set、稀疏数组和共享缓冲区。RegExp 导出失败且无下载 |
| A-M04 | 服务强制令牌，页面绑定文件与快照 | 未传、空值、过期预览被拒绝。两个页面同时恢复只有一次提交 |
| A-M01 | 保留四表 JSON 扩展字段和原始项目名称，非 JSON 值阻止标准导出 | 导出、文件解析、替换和重新读取逐表相等 |
| A-M02 | 按单笔、字段、整组分别报告，按原单列出参与累计的退款 | 两笔原单同时超额和一笔错误日期独立报告，没有指向正常退款 |
| A-M03 | 统一领域规则，保护旧库中已被引用的缺失分类 | 健康库及 v1～v4 孤立引用升级、原单金额和日期时间异常、跨月退款、JSON v1～v3 |
| A-M05 | 同形行复用列名，事务逐段比较，导出不生成令牌，空补齐跳过重复扫描 | 3 万笔交易和 3000 笔退款，两引擎均保留末尾并发修改 |
| A-L01 | 清理过期反馈，避免重复下载与重复确认，成功恢复后隐藏旧诊断入口 | 真实挂载设置页验证成功、失败、重试和连续点击 |
| A-L02 | 修正超额及异常关联样本，使用不同源、目标账本 | 原生第 22 次新增请求成功后中止，四表全部回滚 |

### 修改范围

- 业务文件为 `src/App.vue`、`src/domain/ledger-integrity.ts`、`src/domain/refund.ts`、`src/repositories/db.ts`、`src/services/backup.ts`、`src/services/ledger-snapshot.ts`、`src/services/ledger-value.ts`、`src/views/SettingsView.vue`。
- 测试文件为 `tests/restore-with-preview.ts`、`tests/unit/backup-consistency.test.ts`、`tests/unit/backup.test.ts`、`tests/unit/birthday-video-repository.test.ts`、`tests/unit/category.test.ts`、`tests/unit/diagnostic-backup.test.ts`、`tests/unit/ledger-integrity.test.ts`、`tests/unit/ledger-snapshot.test.ts`、`tests/unit/refund.test.ts`、`tests/unit/schema-migration-v5.test.ts`、`tests/unit/settings-recovery.test.ts`。生日视频仓储用例仅接入必填预览，未改视频逻辑。
- 文档为 `docs/development/feature-expansion-plan.md` 与本文件。数据库仍为 v5、五张表、19 个默认分类。标准 JSON 仍为 v3，交易、退款模型和 CSV 格式不变。

### 独立验证

- Node 22.20.0，使用仓库外 git archive 副本和离线 npm ci。基线 48 文件 528 项，第二轮 51 文件 597 项全部通过，净增 69 项。强制 vue-tsc 及额外覆盖本轮测试源码的类型检查通过。临时目录一轮使用系统 Node 25 时出现历史 localStorage 问题，已固定 Node 22 重新验证。
- Oxlint 1.76.0 检查 src 和 tests，零错误，6 条原有生日测试告警。Prettier 3.8.1 检查 src、tests 的 TS/Vue 文件和这两份文档，基线 71 个文件存在差异，当前 70 个，未增加差异文件。
- 生产构建通过，Service Worker 作用域 `/caelum-ledger/`，预缓存 12 项。Chromium 151 与 WebKit 26.5 在 320、375、390、430 像素明暗主题共 16 组通过。关闭本机服务后两引擎均由 Service Worker 返回 200，重载和新标签页均可导出、恢复。Playwright 的 setOffline 模式下 Chromium 通过，WebKit 在基线和修复版均报内部错误。
- Node 22 与 fake-indexeddb 的同条件样本中，3 万交易和 3000 退款的令牌由 5,913,474 字符降至 3,071,915，强制 GC 后保留堆增量由约 11.77 MB 降至 6.08 MB。标准导出中位耗时 93.3 → 61.5 ms，完整检查 54.2 → 59.6 ms，预览 55.8 → 65.6 ms。1.6 万条缺失分类诊断由 548.9 → 33.2 ms，输出 1.6 万项。此为合成数据测量，不能代表真机性能。

### 待人工验收

- iPhone Safari 与主屏幕 PWA 的系统文件选择、下载保存、断网冷启动和大账本内存表现。
- VoiceOver 读出成功、错误提示和覆盖确认。使用独立测试账本验证跨页面并发修改及取消恢复。
- 未支持的 Blob、RegExp、可变长度 ArrayBuffer 等值明确阻止导出及覆盖，不自动清理数据。Phase 2.2-B、Phase 2.2-C 和 Phase 3 均未启动。

## Phase 2.2-A · 第三轮修复（已开发，待人工验收）

基线为 `32c54ef37e3955602bb5016cd7dc39ebe2f16fb6`。本轮不启动 Phase 2.2-B、Phase 2.2-C 或 Phase 3，不修改 Dexie v5、JSON v3、交易退款模型及五张表。

| 问题 | 修复及验证 |
| --- | --- |
| R3-H01 | 交易、退款编辑在事务内合并当前记录，只更新业务字段，保留未知扩展字段、创建时间、ID 和循环/共享结构；新增恢复后编辑回归测试。 |
| R3-M01 | 账本列表只从真实退款流水生成摘要，历史 `refundSummary` 扩展不再影响展示；覆盖无流水、存在流水、删除流水及编辑派生对象。 |
| R3-M02 | 新增退款事务同时读取原交易、退款和分类，复用完整性规则，异常原单拒绝，停用分类的历史账单仍可退款。 |
| R3-M03 | 账本和统计项目搜索统一使用 `projectMatchKey`，保留原始项目文本，覆盖全半角、连续空白及大小写。 |
| R3-L01 | 诊断测试解码器补全全部固定长度 TypedArray 和 DataView，并拒绝越界引用、未知节点、非法视图长度和畸形结构。 |
| R3-L02 | 延期至 Phase 2.2-C，继续拒绝未知 `defaultOrigin`，本轮未修改。 |

当前状态：代码和测试已完成，待最终质量验证、独立本地提交及人工验收。四个受保护文件不纳入本轮提交。

## Phase 2.2-B · 跨页面草稿与恢复同步（已开发，待人工验收）

基线为 `3feac465ed09fb0c001c41139552c35d2bcfd35c`。本阶段仅处理跨标签页未保存草稿保护、恢复后的页面同步和过期编辑防护，不启动 Phase 2.2-C 或 Phase 3，不推送和部署。

### 完成内容

- 新增 `src/domain/record-equality.ts`，在交易、退款和分类仓储写事务中比较编辑快照，阻止旧草稿覆盖其他页面的修改或删除。
- 新增 `src/services/ledger-sync.ts`，提供 `BroadcastChannel` 与 `storage` 事件降级通知、脏草稿登记和 PWA 更新请求阻断。普通写入成功后广播 `mutation`，恢复事务成功后广播 `restore`。
- `RecordSheet.vue` 和 `CategoryManager.vue` 收到外部恢复或写入事件时保留草稿并显示继续编辑、放弃并重新加载选项。账单页面从后台恢复时重新检查当前记录。
- `LedgerView.vue`、`StatisticsView.vue`、`SettingsView.vue` 接收跨页面事件并刷新或清除过期恢复预览。`App.vue` 更新 Service Worker 前询问其他页面是否存在脏草稿。
- 新增 `tests/unit/phase-2.2-b.test.ts`，覆盖交易过期编辑、退款过期编辑与删除、脏草稿阻断更新请求和恢复事件通知。原有记账表单断言同步更新为验证快照参数。

### 数据与兼容边界

Dexie 保持 v5，JSON Schema 保持 v3，仍为五张 IndexedDB 表。没有新增同步表、没有改变交易或退款字段。广播事件不包含账务内容，只传递类型和随机标识。记录比较失败按冲突处理，数据库事务失败仍由 Dexie 回滚。没有真实用户账本参与测试。

### 验证结果

- 定向回归：相关交易、退款、分类和同步测试通过。
- 全量 Vitest：53 个文件、621 个用例通过。
- `npx vue-tsc -b --force`：通过。
- `npm run build -- --outDir /private/tmp/caelum-p22b-build`：通过，PWA 生成 `sw.js`，预缓存 12 项。
- Prettier 3.8.1 已检查本阶段文件。已有文件包含基线格式差异，未对无关内容做批量重排。
- 本地提交：`fix: protect cross-tab drafts and synchronize restores`。未推送 GitHub。

### 待人工验收

- [ ] Chromium 与 WebKit 双标签页恢复账本时，脏交易、退款和分类草稿保持不变，放弃后显示最新数据。
- [ ] 320、375、390、430px 浅色和深色模式下检查外部变更提示、键盘焦点、底部操作区和滚动。
- [ ] PWA 更新提示在其他标签页有未保存草稿时阻止更新，无脏草稿时可继续更新。验证 `visibilitychange`、`pageshow`、离线冷启动和 Service Worker 更新。
- [ ] iPhone Safari、主屏幕 PWA、VoiceOver 的真机验证仍未完成。

## Phase 2.2-C · 历史来源标记兼容（已开发，待人工验收）

基线为 `c3559f3f0fb60eda6ede3d55be8e8137aaa2a19d`。本阶段只处理 `defaultOrigin` 的跨版本身份边界，不启动 Phase 3，不推送和部署。

### 完成内容

- `src/domain/category.ts` 增加来源标记校验。`v5` 仅在新增默认分类的 ID、方向和规范化名称匹配时才被识别为默认项。旧数据缺少标记时保留为历史自定义分类，旧页面改名造成的失配 `v5` 标记不会继续锁定分类，主动保存时清除。
- `src/domain/ledger-integrity.ts` 对未知来源标记生成逐分类异常。标准备份、恢复预检和编辑拒绝覆盖异常记录，诊断备份仍保留原始四表数据。
- 新增 `tests/unit/phase-2.2-c.test.ts`，覆盖 JSON v1/v2/v3 缺失标记、旧页面写回、有效与失配标记、未知标记的标准备份阻断、诊断保留、编辑保护和恢复前原账本不变。

### 数据与兼容边界

Dexie 仍为 v5，JSON Schema 仍为 v3，仍为五张 IndexedDB 表和 19 个默认分类。没有批量改写分类，没有改动交易、退款或 CSV 数据模型。缺少 `defaultOrigin` 的历史分类不会被猜测成默认项，未知来源值不会被丢弃或自动修正。

### 当前验证

- 定向回归：`tests/unit/phase-2.2-c.test.ts` 8 个用例通过，包含 v1/v2/v3 三种备份版本。
- 独立副本使用 Node 22.20.0 和独立 `npm ci --offline` 依赖完成全量 Vitest，54 个测试文件、630 个用例全部通过。分类管理、设置恢复和 Phase 2.2-C 专项合计 34 个定向用例通过，失配 v5 标记仍可按旧页面兼容路径编辑。
- `vue-tsc -b --force` 通过。Oxlint 检查本阶段业务与测试文件无新增诊断，项目既有生日测试的历史 unused 警告未改动。Prettier 按项目单引号、无分号、120 列规则检查本阶段代码通过，文档整文件仍保留基线已有格式差异，未批量重排。
- 生产构建通过，输出到仓库外临时目录，PWA 生成 `sw.js`，预缓存 12 项，manifest 和资源基路径保持 `/caelum-ledger/`。
- 独立 Chromium 151 与 WebKit 26.5 在 320、375、390、430px 的浅色和深色上下文均通过。验证了缺失来源标记的分类不被锁定、未知来源值显示标准备份失败和诊断入口，页面无应用级异常。该结果是自动化浏览器验证，不等同于 iPhone 真机测试。

### 待人工验收

- [ ] 用隔离测试账本验证旧 v1/v2/v3 文件恢复后分类 ID、名称、图标、排序、启用状态、交易和退款关联不变。
- [ ] 验证旧页面写回同 ID 无标记分类时，新页面不锁定或覆盖该分类，释放同名后仅补入缺失默认项。
- [ ] 验证未知来源标记只能导出诊断文件，不能标准恢复或编辑覆盖。
- [ ] iPhone Safari、主屏幕 PWA 和 VoiceOver 的跨版本打开、前后台恢复及离线冷启动仍需真机验收。

## Phase 3 · 可选借贷管理（已开发，待人工验收）

基线为 `92e6521f906b9004a474bfe19631efcb81392538`。本阶段仅实现借出款和归还管理，不启动后续阶段，不推送或部署。

### 完成内容

- Dexie 升级至 v6，新增 `loans` 和 `loanRepayments` 两张表。原有交易、退款、分类、设置和生日视频数据未改变，默认关闭借贷功能。
- 设置页新增“功能管理 → 借贷管理”开关。关闭时隐藏首页借贷卡片、快捷借出入口并阻止借贷写入，已有借贷记录保留，重新开启后恢复显示。
- 借贷领域规则覆盖正整数金额、借出和归还日期、预计归还日期、部分归还、重复归还、结清、删除归还、不能降低到已归还金额以下和逾期判断。状态与剩余金额按流水实时计算，不持久化派生字段。
- 借贷仓储在事务内重读功能开关、主记录和归还记录，保留未知扩展字段并使用编辑快照阻止过期草稿覆盖。普通收支统计、分类统计、项目统计和 CSV 不读取借贷表。
- 备份 schema 升至 v4。v1/v2 备份补空退款和借贷数组，v3 备份保留退款并补空借贷数组，v4 完整保存六张账本相关表及功能开关。恢复在同一事务内清空和写入六张表，生日视频表保持独立。
- 账本首页月度统计卡片下方增加待收回金额和待归还笔数入口。快捷加号在开启时提供“记一笔”和“借出一笔”，不增加底部导航按钮。新增 `/loans` 页面，支持借出款列表、详情、编辑、删除、归还记录新增/编辑/删除和筛选。

### 修改文件

- 新增 `src/domain/loan.ts`、`src/repositories/loan.ts`、`src/repositories/settings.ts`、`src/components/LoanSummaryCard.vue`、`src/components/QuickAddMenu.vue`、`src/views/LoansView.vue`、`tests/unit/loan.test.ts`。
- 修改 `src/domain/types.ts`、`src/repositories/db.ts`、`src/services/ledger-snapshot.ts`、`src/services/backup.ts`、`src/views/SettingsView.vue`、`src/views/LedgerView.vue`、`src/App.vue`、`src/main.ts`，以及现有版本和 UI 测试中的 v6/v4 兼容断言。

### 数据和备份兼容

- Dexie 当前数据库版本为 v6，JSON 备份版本为 v4，默认分类仍为 19 项。没有新增 Transaction、Refund 字段，没有把借贷写入普通交易或退款。
- 标准备份先检查借贷主表、归还流水、引用关系、金额累计和日期约束。异常数据阻止标准备份，诊断备份仍保留原始四表及借贷两表并标记不可恢复。
- 旧 JSON v1/v2/v3 不携带非空借贷数据时可恢复并补空数组。v4 需要 `loans` 和 `loanRepayments` 数组。恢复失败由 Dexie 事务整体回滚。

### 验证结果

- Vitest：55 个测试文件，635 个用例全部通过。
- `npx vue-tsc -b --force`：通过。
- 生产构建：通过，PWA Service Worker 生成，预缓存 12 项，输出使用仓库外临时目录。
- Oxlint：本阶段业务代码和专项测试无新增诊断。Prettier：本阶段新增文件按项目规则通过，历史文件未批量重排。Chromium/WebKit 在 320、375、390、430px 完成开关、借出、部分归还和余额更新验证，Service Worker 注册范围为 `/caelum-ledger/`。iPhone Safari、主屏幕 PWA、VoiceOver 仍需人工验收，不能以浏览器模拟代替。

### 待人工验收

- [ ] 设置开关关闭、开启、刷新和写入失败时的状态，以及关闭后已有记录是否保留。
- [ ] 借出、部分归还、多次归还、结清、删除归还、编辑金额和删除限制。
- [ ] 320、375、390、430px 的列表、表单、软键盘、深色模式和底部操作区。
- [ ] v1/v2/v3 备份恢复、v4 借贷往返、覆盖借贷数据的确认提示和失败回滚。
- [ ] iPhone Safari、主屏幕 PWA、VoiceOver、离线冷启动和真实触摸区域。
