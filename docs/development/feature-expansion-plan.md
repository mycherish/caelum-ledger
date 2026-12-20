# 云岫账本 · 功能扩展技术审计与实施计划

审计基线为 main 的 83cee2a46b51df71f266bc67288ad67900224192（关联退款、跨月净支出和备份）。下文的“已有”均指此提交。所有路径相对仓库根目录。阶段完成情况、测试证据和提交定位见 [进度记录](feature-expansion-progress.md)。接手时先核对当前源码和 Git 状态，不能假定基线仍是 HEAD。

| 阶段 | 审核范围 | 开发状态 | Dexie | JSON | 表数 |
| --- | --- | --- | --- | --- | --- |
| 0 | 代码审计和产品决策 | 已完成 | 4 | 3 | 5 |
| 1 | 分类管理与单字图标 | 已开发，待人工验收 | 4 | 3 | 5 |
| 1.1 | 分类管理与恢复缺陷修复 | 已开发，待人工验收 | 4 | 3 | 5 |
| 2 | 人情往来和礼金默认分类、记账表单 | 已开发，待人工验收 | 5 | 3 | 5 |
| 2.2-A | 恢复一致性、诊断备份、账本完整性 | 第二轮已开发，待人工验收 | 5 | 3 | 5 |
| 2.2-B | 跨页面草稿、恢复同步、过期编辑防护 | 已开发，待人工验收 | 5 | 3 | 5 |
| 3 | 可关闭的借出款管理 | 待开始，未授权 | 6 | 4 | 7 |

每阶段独立交付、本地提交、报告并停止。下一阶段须在上一阶段人工验收后获得明确授权。总体路线通过不代表可以连续开发。未经授权不推送。首次审计时 .gitignore 有未暂存修改，diagnostics/phase-1.4.4b/ 有未跟踪诊断文件，严禁将其纳入功能提交。

## 1. 基线架构与数据流

- Vue 3 + TypeScript + Vue Router + Vite + Dexie。只在当前 origin 的 IndexedDB 保存账本。无账号、后端、云同步、外部图标请求或分析服务。金额用正安全整数分，账务日期用本地 YYYY-MM-DD。沿用 src/domain/money.ts、src/domain/date.ts、src/domain/id.ts。
- src/domain/ 管业务模型与纯函数，src/repositories/ 管索引、读写和事务，src/services/ 管文件，src/composables/ 放共享响应式状态。src/views/ 组织流程，src/components/ 处理交互。遵守 AGENTS.md，不引入额外 UI 框架。
- src/main.ts 定义 /、/record（首页子路由，覆盖层）、/statistics、/settings、/import。src/App.vue 共享月份、控制壳层和更新提示。src/components/AppTabBar.vue 有账本、统计、设置三个目的地，中央加号只发 add，由 App 直接进入 /record。没有快捷菜单。全空账本隐藏加号，src/views/LedgerView.vue 有独立“记一笔”按钮。
- src/components/BottomSheet.vue 使用原生 dialog、Teleport 到 body、背景滚动锁、焦点恢复、busy 及键盘 inset。配合 src/composables/useVisualViewport.ts。复用 src/styles/tokens.css、src/styles/components.css，44px 最小触控区、品牌绿、暗色、顶底安全区、可见焦点和减少动态效果。避免叠加弹窗。
- vite.config.ts 固定 /caelum-ledger/ 的 base、manifest start_url、scope、Workbox index.html fallback。更新由用户确认。public/404.html 与 src/router/github-pages.ts 恢复 Pages 深链。首次 HTTPS 成功加载后应离线可用。部署由 .github/workflows/deploy.yml 负责，main 推送或手动触发，Node 22、npm ci、npm test、npm run build、部署 dist。不要改动独立博客仓库。

### 存储与统计

src/repositories/db.ts 中数据库名为 caelum-ledger。v1 建账单、分类、设置，v2 加视频，v3 加项目和导入索引并补默认分类，v4 加退款表。

| 表 | 主键与索引 | 行为 |
| --- | --- | --- |
| transactions | id, type, categoryId, date, [date+type], project, importKey | 普通 expense / income，另有 amount、time、note 和时间戳 |
| categories | id, type, sortOrder, isActive | Category 另有 name 和 icon 字符串，历史交易只引用 ID |
| settings | key | value 为 unknown，另有 updatedAt，基线无通用设置仓储或功能开关 |
| birthdayVideos | id | 本地素材，独立于账本备份、恢复和业务迁移 |
| refunds | id, transactionId, date | 独立正数流水，分类与项目从原支出读取 |

src/domain/types.ts 定义 Transaction、Refund、LedgerEntry、Category、AppSettings、BackupFile。src/repositories/ledger.ts 的 entries 在同一读事务查询当月到账退款、当月支出全部历史退款及其他月份原单。只读合并为 LedgerEntry。src/repositories/refund.ts 在写事务中复核原单及其他退款，src/domain/refund.ts 用递减余额校验。编辑原单不能破坏退款约束，存在退款不能删原单。

src/domain/statistics.ts 中 summarize、netExpense、rankCategoriesByExpense、projectExpenses 决定口径。净支出为期间原支出减到账退款，结余为收入减净支出。净退回不进正支出占比分母。项目排行覆盖所有月份，退款冲减金额，笔数只算支出。src/views/ledger-summary.ts 处理日分组，src/views/ledger-filter.ts 按项目、备注和分类过滤。src/domain/category-suggestions.ts 按启用状态、近 90 天次数、最近使用、历史次数、默认排序推荐。src/components/RecordFormFields.vue 默认展示四格，当前分类优先，历史停用分类保留占位。

### 文件与恢复

src/services/backup.ts 在同一读事务导出交易、退款、分类和设置。v3 JSON 格式为 caelum-ledger-backup，带 exportedAt。可读 v1/v2（无退款）和 v3（必须有退款数组）。先检查字段、金额日期、重复键、分类引用与类型、退款关联和累计额度。src/views/SettingsView.vue 预览数量，空备份额外确认。恢复前再校验，然后在一个写事务替换四表，失败整体回滚。覆盖恢复没有自动撤销。视频不在文件中。只在明确的覆盖恢复中替换数据，升级迁移禁止清表。

普通 CSV 列为日期、时间、类型、金额(元)、分类、项目、备注、流水ID、原账单ID。退款可导出，导入时拒绝退款。src/domain/csv-import.ts 按源分类名和收支类型建议映射，拒绝已停用或类型不符的目标。src/views/ImportView.vue 预览，src/services/csv-import.ts 在读写事务复算重复和映射后只追加。不要使用真实用户账本作测试。

## 2. Phase 1 · 分类管理及图标选择

### 已审核的交互与边界

设置增加“分类管理”，不重做设置页。单个 Modal 内查看支出/收入分类，进入新增或编辑，显示大图标预览、名称和按语义分组的本地单字目录。提供明确的选中反馈、读屏说明、键盘操作、取消、错误重试和保存反馈。窄屏网格自适应，名称输入时底部操作可见。无 Emoji 主图标、外部图标库、排序拖拽、层级、预算、合并或物理删除。

默认分类只改图标，自定义分类可以改名称、图标、停用和恢复。编辑不改 ID、类型、排序。新增用 createId，追加同类型末尾。名称去首尾空白，新增或重命名限制 1～12 个字符，同类型查重包含停用项，异类型可同名。新选择必须在目录内。已有旧图标原值可以保留，不能把目录白名单套到历史备份上。停用项不进入新账推荐和 CSV 目标，历史账单、退款、分类筛选、统计和旧账回填保留。

### 现有文件与修改映射

| 需求 | 基线位置及缺口 | 实施文件 |
| --- | --- | --- |
| 入口/管理 | src/views/SettingsView.vue 尚无分类入口 | 修改该页，新增 src/components/CategoryManager.vue |
| 图标选择 | src/domain/categories.ts 仅默认单字数组，没有选择器 | 新增 src/domain/category-icons.ts、src/components/CategoryIconPicker.vue |
| 业务规则 | src/domain/types.ts 已有 Category 六字段 | 新增 src/domain/category.ts，不改模型 |
| 写入 | src/repositories/ledger.ts 的 saveCategory 直接 put，源码无调用方 | 收窄写入接口，在 categories 读写事务重读原值、查重并新增或更新允许字段，编辑不存在的 ID 必须失败 |
| 图标展示 | src/components/RecordFormFields.vue、src/components/TransactionRow.vue 已显示单字，src/views/LedgerView.vue 筛选及 src/views/StatisticsView.vue 排行以文字为主 | 统一渲染、兼容未知值。保留退款“退”的特殊含义 |
| 兼容 | src/repositories/db.ts、src/services/backup.ts | Dexie v4 和 JSON v3 保持原样，无升级、无重写、无清表 |
| 验证 | tests/unit/ 分类推荐、账本、退款、备份、CSV 既有用例 | 增加分类领域、仓储、组件及跨页面测试，见进度文件 |

**验收与风险** — 默认身份按内置 ID 精确识别，不能按名称或前缀误判。并发同名最多一个成功，失败不改原数据。测试新增收支、异类同名、空名/超长、非法图标、默认改图标和禁止改名、停用后重名及恢复、编辑旧图标、保存取消和读写失败。关联账单与跨月退款逐字段不变。旧 JSON 可恢复，新分类与图标导出再恢复一致。记账、账本、筛选、管理和分类排行展示一致。检查键盘焦点、窄屏点击及暗色，执行通用质量门槛。

## 3. Phase 2 · 默认分类补齐及记账表单（已开发，待人工验收）

| 类型 | 名称 | 图标 | 固定 ID | 默认 sortOrder |
| --- | --- | --- | --- | --- |
| 支出 | 人情往来 | hand-heart | expense-12 | 12 |
| 收入 | 礼金 | gift | income-5 | 5 |

基线支出 expense-0～11 依次为餐饮、交通、购物、居住、娱乐、医疗、日用百货、其他、数码产品、通讯、工作、孩子。收入 income-0～4 为工资、奖金、兼职、理财、其他。新安装从 12+5 变为 13+6。原有 ID 由数组下标生成，禁止中间插入或重排。复用 Phase 1 目录。婚礼、白事、生日、满月、乔迁等写备注，不增加二级分类或人情模块。

| 位置 | 实施方案 |
| --- | --- |
| src/domain/categories.ts | 固定原 17 项和新增两项的 ID，在 src/domain/category.ts 复用名称校验规则，纯函数分别返回缺失项和 ID 冲突项。保留用户原始字段，不做相近语义合并 |
| src/repositories/db.ts | v3 的 applyV3CategoryMigration 固定使用原 17 项，保留原有 expense-6 从日用到日用百货的历史语义。新增 v5 数据迁移，在 upgrade 事务只追加缺失项。全新库和空分类表初始化 19 项，非空表仅补两项中的缺失项 |
| src/services/backup.ts、src/views/SettingsView.vue | JSON 仍为 v3。恢复不会再触发 v5 升级，先验证原文件及分类引用，再复用补齐函数，确认页区分原有和补入数量，统一事务恢复 |
| src/domain/csv-import.ts、src/views/ImportView.vue、src/views/LedgerView.vue、src/views/StatisticsView.vue | 验证动态分类识别、类型、筛选及统计。仅有实际缺口时修改，不增加婚礼等自动映射 |

表单只调整 src/components/RecordFormFields.vue 的项目、日期与时间、备注顺序。日期和时间并排，保留原生输入、时间清除、项目推荐、软键盘及退款限制。交易仓储沿用独立 date、可选 time、project 与 note。

**冲突与风险** — 先检查 ID 和同类型规范化名称，任一命中不插入，不覆盖。停用项保持停用，异类型同名独立处理。新 ID 被其他记录占用时在分类管理及恢复预览提示冲突，不强改或自动合并。禁止让跨级升级在 v3 提前插入新分类。首次安装、v5 迁移和旧 JSON 补齐要幂等。恢复补齐不能掩盖原文件损坏的引用。

**测试与验收** — 新装 19 项，v1/v2/v3/v4 分别到 v5，已修改图标、旧自定义分类、停用、冲突、同名、重复补齐、迁移故障回滚。比对每条交易、项目、importKey、设置、退款、视频。v1～v3 JSON 恢复、重开再恢复无重复。人情支出 1000 和礼金收入 600 分别进入正确收支，人情退款只冲支出。验证手机展开选择、分类筛选、排行、CSV 方向、同名混合映射和导出。检查 tests/unit/schema-migration.test.ts、tests/unit/schema-migration-v1.test.ts、tests/unit/ledger.test.ts、tests/unit/refund.test.ts、tests/unit/birthday-video-repository.test.ts、tests/unit/backup.test.ts 中的版本与数量，增加数据保留断言，不降低已有覆盖。

### Phase 2.1 · 分类安全与表单交互（已开发，待人工验收）

以下规则优先于 Phase 2 里仅依赖名称和 ID 的判断。Dexie 仍为 v5，JSON 仍为 v3，默认目录仍为原 17 项加两项。禁止清表升级或把历史交易批量改为新分类。

1. H01 · 来源。只有应用新补入的两项带可选分类属性 `defaultOrigin: 'v5'`。校验同时核对目录 ID、方向和规范化名称。旧版无标记记录无法可靠推断来源，包括早期 Phase 2 的同形记录，按可编辑分类处理，禁止回填猜测值。JSON 恢复保留有效标记。原 17 项的规则不变。新默认项停用时仅开放恢复和图标操作，恢复要在写事务内复核重名。冲突时保留草稿。旧版改名造成标记失配时，后续编辑不继承失效标记。
2. H02 · 引用。src/repositories/db.ts 的 inspectCategories 在同一事务通过 categoryId 查找缺失新增 ID 的原单，再按 transactionId 读取关联退款，用 validateRefunds 核对。只要有原单就阻止该 ID 自动补齐，即使原分类表为空或同名分类暂时占位。src/App.vue 提示缺失 ID、账单与退款数量和异常原因。核对原账及有效备份后再决定如何处理。不得将带孤立引用的导出文件当作可直接恢复的有效备份。
3. M01 · 跨版本。升级、启动、运行中分类完整性检查和释放默认名称统一使用 planV5Categories。JSON 导入先验证原始引用再规划。liveQuery 只读检查，补齐前在独立读写事务重新计算。修复版收到 versionchange 关闭连接并禁用自动重连，ready 拒绝更高原生版本，不自动刷新或丢弃草稿。无法远程修改已经在运行的旧脚本，旧页面仍可写入，兼容路径负责安全补齐，不能撤销用户主动确认的旧版覆盖恢复。升级前应备份，保存草稿后关闭旧页面。
4. M02 · 名称释放。仅当修改曾占用新增分类名称的记录时，src/repositories/ledger.ts 将交易、退款表加入分类事务。保存改名和补齐一起提交或回滚，分类 ID、原图标、排序和历史关联不因补齐改变。
5. M03 / L01 · src/components/RecordFormFields.vue 以项目输入框和推荐按钮为统一焦点范围。focusout 核对 relatedTarget，内部导航不收起。指针按下期间保留布局，释放后留出 click 投递时间，取消、窗口失焦和卸载清理监听。日期、可空时间、项目、备注和退款字段格式不变。

浏览器回归使用独立 Playwright 环境，不添加项目依赖。构建后在本机 127.0.0.1 启动 Vite preview，通过 PREVIEW_PORT 指定端口，默认 4173。NODE_PATH 可指向外部安装 Playwright 的 node_modules。运行 `node tests/browser/record-project.cjs` 检查 Chromium 与 WebKit 四种宽度下的明暗主题、清除和键盘操作。将 V4_DIST 指向 6296b84 的独立生产构建目录，再运行 `node tests/browser/category-versions.cjs`。使用两个版本的合成空账本，测试旧页面停用、覆盖恢复、重开、后续版本变化和保留草稿。不得使用真实用户浏览器配置。

### Phase 2.2-A · 数据安全加固（第三轮已开发，待人工验收）

第一轮从 `d0b66786b4c3e60537079ae6a4984060233efb76` 开始。第二轮修复基线为 `43ef658e26744187b571aef36c9cf1be37943f9f`。只覆盖 R-C01、R-H02、R-M01 的九个复审问题。数据库仍为 Dexie v5，JSON 仍为 v3，保留 19 个默认分类和 5 张表。只备份账本四表，生日视频表不进入任何清表、导出或恢复操作。交易和退款模型、日期时间含义、退款归属月份、CSV 格式与 PWA 更新机制保持不变。

#### R-C01 · 恢复预览与写入一致性

1. `src/views/SettingsView.vue` 读取文件并执行预检，将备份和令牌放在同一个浅响应式预览对象里。读取和生成文件时禁用重复操作。空账本仍须单独勾选确认。成功、取消、冲突或预览失败时释放预览。事务写失败可以在原对话框重试，重试依旧比较原快照。
2. `src/services/ledger-snapshot.ts` 在同一只读事务读取 transactions、refunds、categories、settings，按主键和记录字段名的确定顺序比较。普通行复用列名，分别编码缺失、显式 undefined 和空值。复杂行使用 `src/services/ledger-value.ts` 的引用图。对象键顺序不影响结果，数组和 Map、Set 可观察的迭代顺序保留。IndexedDB 按行克隆，引用编号在每一行重新开始。
3. `src/services/backup.ts` 的 `restoreBackup(data, expectedSnapshotToken)` 要求非空令牌。写事务前校验并复制输入，避免 Vue 代理或等候期间的外部修改。最终四表读写事务中先重读并逐段比较，遇到差异或不支持的类型立即退出。相同才执行四次 clear 和四次 bulkAdd。全部请求都受同一个事务保护。最终比较不拼接第二份整库字符串。
4. 令牌仅存在于本次预览的内存中，不写入数据库或文件。标准和诊断导出均从独立的同一时点四表读事务获取数据，不生成恢复令牌。

#### R-H02 · 标准文件和诊断文件的界限

- 标准 `caelum-ledger-backup` 接受 v1、v2、v3，导出 v3。旧版无退款表按空退款集合处理。标准导出与恢复预检共享领域规则和 JSON 表达能力检查。原有扩展字段与项目原文在 JSON 可无损表达时原样保留，项目名只使用规范化副本检查合法性。仓储写入的交易 time、project、importKey 和退款 time 若显式为 undefined，沿用旧 JSON 的可选字段缺省语义。其他位置的 undefined、共享引用、循环、负零、非有限数、特殊对象和数组空洞均阻止标准导出。
- 诊断文件使用 `caelum-ledger-diagnostic-backup`、`restorable: false`、`integrityIssues` 和四张原始表。普通恢复同时核对格式和禁止恢复标记。普通 JSON 记录使用 `encoding: json`。出现特殊值时，`encoding: structured-rows-v1` 表示四个数组均按行保存为 `{ root, nodes }`。编码失败给出明确提示，不触发下载，不报告成功。诊断文件和标准文件同样含有敏感账务数据，仅应在本机保存。
- 图中的字符串、布尔值、普通有限数和 null 直接保存。标签 `undefined`、`number`、`bigint` 表示显式空值、特殊数字和十进制大整数。`ref` 指向本行 nodes 的从零开始的下标。对象和数组保留键值对，数组另存长度。map 和 set 保留顺序，date 保存毫秒，buffer 保存完整的 Base64 字节，view 保存视图类型、底层缓冲区引用、字节偏移和字节长度。读取时先分配容器再解析其子引用。只在 `tests/unit/diagnostic-backup.test.ts` 中实现验证用读回逻辑，应用没有诊断文件恢复入口。
- Blob、RegExp、可变长度 ArrayBuffer 等当前不能可靠编码的值会明确阻止诊断导出和覆盖恢复。保留原始账本，不能提示用户清除站点数据。遇到此类数据需先核查类型，后续另行确认支持范围。

#### R-M01 · 分类、交易和退款完整性

- `src/domain/ledger-integrity.ts` 统一校验交易、分类、退款及设置元数据。逐字段报告非法金额、收支方向、日期、可选时间、项目、导入标识、备注、主键、时间戳及重复键。检查每笔交易的分类引用与方向。错误按记录产生，保留可用的 transactionId、refundId、categoryId、settingKey 和 field。
- `src/domain/refund.ts` 共享单笔及整组退款规则。单笔错误指向对应退款。累计超额按原交易报告一次，列出参与金额计算的 refundIds，不指定一笔无辜的退款。用递减余额避免整数相加溢出。损坏的原单不会产生新的无效退款。
- `src/repositories/db.ts` 在原有升级事务内检查旧分类 ID 的交易引用。v1、v2 跨级升级时先用 categoryId 索引排除已被占用的缺失 ID。v5 补齐同样排除所有被孤立交易引用的候选默认项。健康空账本仍初始化 19 项。没有缺项时跳过补齐专用的整库读取，运行期完整检查仍覆盖四表。`src/App.vue` 只持有简短提示，完整问题保留在诊断文件中。
- `src/views/SettingsView.vue` 在操作开始前清除旧反馈。标准备份失败可转到诊断导出，恢复健康账本后隐藏旧诊断入口。过期预览和无法比较的记录均不得触发任何 clear。

#### 验收与回归

| 问题 | 验证文件及场景 |
| --- | --- |
| A-H01、A-M04 | `tests/unit/ledger-snapshot.test.ts`、`tests/unit/backup-consistency.test.ts` 覆盖键序、值类型、引用、缺失令牌、两连接、并发恢复与零清表 |
| A-H02、A-M01 | `tests/unit/diagnostic-backup.test.ts` 验证诊断文件真实 JSON 往返、共享二进制视图、不可恢复标记、四表扩展与失败边界 |
| A-M02、A-M03 | `tests/unit/ledger-integrity.test.ts`、`tests/unit/refund.test.ts` 验证多个异常原单、字段定位、整数边界、旧库升级和原始关联不变 |
| A-M05 | 重复列名压缩与最后一行变更测试，另以 3 万交易、3000 退款和最多 1.6 万异常记录测量耗时及预览堆内存 |
| A-L01、A-L02 | `tests/unit/settings-recovery.test.ts` 和一致性测试覆盖实际下载、失败提示、重复点击、替换不同账本以及写请求成功后中止回滚 |

无并发语境的兼容性测试经 `tests/restore-with-preview.ts` 先读取真实隔离快照，再进入正式恢复服务。禁止在生产中引入绕过预览的备用入口。验证只使用独立 npm 依赖、合成账本和临时浏览器配置。真机验收清单见进度文档。

本轮本地提交后停止。Phase 2.2-B、Phase 2.2-C 和 Phase 3 须另行授权。

## 4. Phase 3 · 可选借贷管理（未授权）

只管借出款与收回。不做借入、利息、催收、通讯录、账户余额或推送。按独立交易域设计，不能给 TransactionType、LedgerEntry、普通分类或收支统计添加借贷类型。

### 交互和文件映射

| 需求 | 基线位置 | 计划修改或新增 |
| --- | --- | --- |
| 开关 | src/views/SettingsView.vue、已有 settings 表 | 设置页新增功能管理“借贷管理 · 记录借出款、部分归还及待收回金额”。拟新增 src/domain/settings.ts、src/repositories/settings.ts、src/composables/useFeatureSettings.ts |
| 数据 | src/domain/types.ts、src/repositories/db.ts | 增加 Loan、LoanRepayment、LoanSummary 及 v6 两表。拟新增 src/domain/loan.ts、src/repositories/loan.ts，参考 src/domain/refund.ts 和 src/repositories/refund.ts 的事务校验 |
| 首页 | src/views/LedgerView.vue 的 HeroCard 下方、收支明细上方 | 拟新增 src/components/LoanSummaryCard.vue。展示全部月份未结清金额和笔数，有逾期时提示数量，切换月份不改变待收回。没有普通收支也可进入 |
| 快捷操作 | src/App.vue、src/components/AppTabBar.vue 的 add 及首页空态按钮 | 开启才展示“记一笔 / 借出一笔”，拟新增 src/components/QuickAddMenu.vue。关闭时保留原始直达 /record 行为，不新增底部导航按钮 |
| 管理页面 | src/main.ts 现有路由 | 增加 /loans 并守卫。拟新增 src/views/LoansView.vue、src/components/LoanDetail.vue、src/components/LoanForm.vue、src/components/LoanRepaymentForm.vue。复用 src/components/NumberPad.vue 和 BottomSheet |
| 文件 | src/services/backup.ts、src/views/SettingsView.vue | 完整 JSON v4、风险预览、确认、恢复刷新。普通 CSV 仍限收支与退款，不混入借贷 |
| 隔离 | src/domain/statistics.ts、src/views/ledger-summary.ts、src/views/ledger-filter.ts、src/domain/category-suggestions.ts、src/domain/project-suggestions.ts | 保持业务计算输入不变，新增对照回归测试 |

开关使用 settings 键 features.loanManagement，布尔值，updatedAt 时间戳。缺失默认 false，读取失败保持关闭并允许重试，写入失败回到原值。用 provide/inject 共享，恢复后立即刷新，多标签和回前台复核。关闭隐藏全部入口、阻止直达路由及旧表单写入，不能删任何借贷数据。重新开启恢复原记录，关闭时仍完整备份。

列表按未结清、已结清、全部筛选。详情展示借款人、金额、借出及预计归还日期、账户、备注、归还历史。支持新增查看编辑删除借出款、记录或修改删除归还、一键填入剩余金额。账户为可选文本，同一借款人多笔借出分别结算。删除须二次确认。

### 数据、规则和事务

- v6 新增 loans（id, borrower, date, dueDate）与 loanRepayments（id, loanId, date），保留已有五表和索引。Loan 字段为 id、borrower、amount、date、dueDate?、account?、note、createdAt、updatedAt。LoanRepayment 字段为 id、loanId、amount、date、account?、note、createdAt、updatedAt。
- 正安全整数分，借款人必填，本地实际发生日期不晚于今天。预计日不早于借出日。归还日不早于借出日，修改借出日不能越过最早归还日。借出金额不能低于累计已还。
- 只在内存按 loanId 分组。已还为流水和，待收回为本金减已还。未还为 pending，部分归还为 partial，剩余为零时 settled。未结清且今天晚于预计日才标逾期，到期日当天不逾期。跨零点及回前台刷新。状态、余额、逾期和次数均不持久化。
- 仓储提供列表、详情、汇总、借出和归还读写及删除。读汇总使用同一快照分组，避免逐笔查询。在覆盖 settings、loans、loanRepayments 的读写事务重读开关、主单及还款。编辑排除自身，禁止换主单、孤立流水、复活已删记录及超额。递减余额避开累加溢出。并发归还、删单或减本金也要满足约束。已有归还禁止直接删除主单，删归还后重算。
- 基线收入 12000、净支出 3000、结余 9000，借出 5000 后还 2000，待收 3000，三项收支完全不变。再还 3000 结清，删除最后一笔恢复待收 3000。日月统计、分类和项目排名、笔数、推荐与退款均保持不变。

### 备份与数据安全

JSON v4 在原文件基础上要求 loans 和 loanRepayments 数组。导出、恢复始终包含开关及全部借贷，无论当前是否开启。用明确的版本分支，不能再用“是否最新版本”判断退款字段。v1/v2 无退款和借贷，v3 必须有退款且无借贷，v4 两类均有。旧版本补空数组，拒绝不符版本夹带数据。保留其他设置，检查开关类型。写事务前校验唯一 ID、日期、金额、借款人、归还引用和累计还款额。

设置页同时显示本地与备份的借出及归还数量。只有借贷的文件也有效，不能只凭普通交易数判空。旧备份将覆盖已有借贷时，单独提示会清除的两类记录数、建议先备份，额外确认后才继续。统一事务覆盖交易、退款、分类、设置、借出和归还六表，失败全部回滚。视频独立保留。

**测试与验收** — 新装与升级默认关闭、刷新、写失败、关开往返、直达和旧标签页。v5 及更早版本升级至 v6 保数据。零金额、分位精度、同人多单、多次归还、全还、超一分、改删归还、减本金、日期边界、到期当天、跨日、无预计日、已结清。并发全额还款仅一笔成功，删除与归还竞争无孤立项，故障中断不产生部分写入。跨年、退款共存、只有借贷、切月及普通 CSV 隔离。v1～v4 恢复、关闭时往返、非法开关、孤立或重复流水、超额、缺数组及六表恢复中断。手机确认空态、快捷菜单、输入、取消、三项导航、离线重启和 /caelum-ledger/loans 深链。

## 5. 实施顺序、质量和回退

1. 分类图标先行，完善缺失的用户入口，无 schema 变化。预计 1.5～2.5 开发日。
2. 默认分类复用目录和同名规则，需 v5 迁移及旧备份补齐。预计 0.5～1.5 开发日。
3. 借贷与分类没有业务耦合，但沿用 v5 升级基线。按设置、领域、数据库、页面、快捷操作、备份、隔离验证顺序实施。预计 4～7 开发日。估算不含等待验收时间。

基线 42 个 Vitest 文件，已有金额、日期、分类频率、账本、筛选、Modal、移动端、迁移、备份、CSV、退款和视频测试。每阶段先记录基线，补领域单测、fake-indexeddb 仓储与迁移测试、JSON 往返及失败回滚、Vue Test Utils + happy-dom 交互测试。执行 npm test、node_modules/.bin/vue-tsc -b 和 npm run build，检查生成的 Service Worker。基线 package.json 没有 format/lint 脚本，记录实际采用的工具及检查范围。检查 320、375、390、430px 和桌面，区分模拟结果、iPhone Safari、主屏幕 PWA 与线上验收。首次 HTTPS 加载后断网，重开验证持久化和更新提示。

执行 git status、git diff、git diff --cached，仅暂存本阶段明确文件，排除构建物、真实用户数据及其他工作。每次提交更新进度并停止。Phase 1 可回退 UI，保留已创建分类。Phase 2/3 的 IndexedDB 不能通过 Git 回退自动降级。升级前先导出备份，出现问题优先发布保留最新 schema 与备份读取能力的向前修复，必要时隐藏新入口。验证旧标签页、PWA 更新及重开。禁止清库降级。

## Phase 1.1 · 第二轮审查修复计划

以 main 7d640ed 为起点，保留 Dexie v4、JSON v3、17 个默认分类及已有模型。仅使用隔离测试库，按下列顺序逐组测试、检查差异、记录进度。

1. H01 在设置页浅引用备份，服务层在写事务前递归校验并重建 JSON 设置。用实际页面导出与恢复核对四表，模拟最后一步失败验证回滚。
2. M01、L01 统一新增、改名和重新启用校验。保留历史原值，规范空白和不可见字符，按字素簇限制 12 字，验证全半角、组合字及 Emoji。
3. M02 优先唯一精确名称，再查历史别名。保留签名中的分类 ID，用原流水身份补充防重。验证 Coffee 导出再导入与改映射。
4. M03 按收支类型与源名称分别映射，界面只列同方向启用项。验证混合导入及无类型旧文件。
5. M04 订阅分类表，前台恢复、保存和冲突后刷新。编辑快照独立，保留事务校验。验证双标签同步和放弃冲突。
6. M05 确认区提供语义和键盘焦点往返，验证继续、放弃及列表定位。
7. L02 分离名称与存储错误，验证改正重名和保留冲突提示。
8. L03 旧图标按字素降级，编辑时可查看原值，验证往返不改写。
9. L04 固定操作区显示当前选择，检查四种手机宽度的浅色和深色布局。

验收需保留原有 439 例，通过全量测试、类型、静态检查及 PWA 构建。浏览器模拟和真机验收分开记录。仅本地独立提交，等待验收。

### Phase 1.1 实施记录与兼容边界

- src/domain/graphemes.ts 优先使用 Intl.Segmenter。缺少该接口时按组合标记、肤色、双区域标记和 ZWJ 表情近似分组，复杂文字分词可能与新浏览器有差异。src/domain/category.ts 用 NFC 保存新增和改名，查重额外使用 NFKC、小写和去表情样式选择符。重新启用检查规范化结果但不改写原名。若旧名无效或重名，用户需主动改名。
- src/domain/category-icons.ts 只降级显示。src/components/CategoryManager.vue 用 liveQuery 读取已有仓储，保留原始编辑快照和现有事务冲突判断。过期草稿放弃后可重新选择最新分类。确认区按表单控件位置恢复焦点，保存区同步显示字形。
- src/views/SettingsView.vue 用 shallowRef 保存预览。src/services/backup.ts 在验证阶段逐层复制 JSON 设置，保留数组、对象和标量，写入失败仍由原四表事务整体回滚。
- src/domain/csv-import.ts 和 src/views/ImportView.vue 用方向加冒号加源名作为内存键，文件格式不变。唯一同名优先，歧义手选。流水 ID 或原导入键匹配先占用原交易签名次数，再按含分类 ID 的内容签名配平。仅有内容且无稳定来源的外部文件无法跨任意改写推断身份，仍需在预览核对。
- 验收证据见进度记录。无需迁移或批处理，不包含后续阶段。

### Phase 2.2-A · 第三轮修复（已开发，待人工验收）

本轮基于 `32c54ef37e3955602bb5016cd7dc39ebe2f16fb6`，只处理第二轮独立审查确认的五项问题。Dexie 仍为 v5，JSON 备份仍为 v3，未改变交易、退款模型或五张表。

- `src/repositories/ledger.ts` 和 `src/repositories/refund.ts` 在事务内读取现有记录，编辑时只更新明确业务字段，保留历史扩展字段、原 ID、创建时间及未知结构化引用。
- `src/repositories/ledger.ts` 展示退款摘要只接受真实 `refunds` 流水生成的结果。历史扩展字段仍原样存储和备份，但不再影响账本派生展示。
- `src/repositories/refund.ts` 新增退款时在同一读写事务内检查原交易字段和分类关联。异常原单被拒绝，停用分类仍允许已有历史账单退款。
- `src/views/ledger-filter.ts` 和 `src/views/StatisticsView.vue` 使用 `projectMatchKey` 统一全半角、连续空白和大小写搜索，数据库中的原始项目名称保持不变。
- `tests/unit/diagnostic-backup.test.ts` 的诊断读回校验覆盖固定长度 TypedArray、DataView、引用越界、缓冲区边界和未知节点类型。R3-L02 的 `defaultOrigin` 拒绝策略保持不变。

回归覆盖 `tests/unit/restored-records.test.ts`、`tests/unit/ledger-filter.test.ts`、`tests/unit/refund-statistics.test.ts` 和诊断备份测试。提交前执行全量 Vitest、类型检查、Oxlint、Prettier、生产构建及 Chromium/WebKit 验证。

### Phase 2.2-B · 跨页面草稿与恢复同步（本轮已开发，待人工验收）

本阶段基于 `3feac465ed09fb0c001c41139552c35d2bcfd35c`，只处理跨标签页未保存草稿保护、恢复后的页面同步和过期编辑防护。Dexie 仍为 v5，JSON Schema 仍为 v3，不增加表，不改变 Transaction、Refund 或 Category 数据模型，也不处理 Phase 2.2-C 的历史来源兼容问题。

- `src/domain/record-equality.ts` 提供确定性记录比较。编辑保存、删除和分类保存均在现有 Dexie 写事务中重新读取当前记录，并与编辑开始时的快照比较。字段、未知扩展字段和嵌套结构不一致时拒绝旧草稿，无法可靠比较时按冲突处理。
- `src/services/ledger-sync.ts` 使用 `BroadcastChannel`，并以 `storage` 事件作为降级通知。事件只携带事件类型、随机事件 ID、来源和更新请求 ID，不写入账本数据。恢复事务成功后才发布 `restore`，普通交易、退款和分类写入成功后发布 `mutation`。
- `src/components/RecordSheet.vue`、`src/components/CategoryManager.vue` 注册脏草稿守卫。收到其他页面恢复或写入事件时保留输入，显示“继续编辑”与“放弃并重新加载”，保存或删除时由仓储快照校验做最终保护。页面重新获得前台焦点时再次读取当前记录。
- `src/views/LedgerView.vue`、`src/views/StatisticsView.vue` 收到恢复或普通写入事件后刷新，并在回到前台时重新读取。设置页收到恢复事件会清除过期的恢复预览。PWA 更新按钮在发送更新请求并确认没有其他标签页脏草稿后才允许更新。

事件通知不是数据真相，IndexedDB 事务内的记录比较才是最终门禁。广播或可见性事件可能不可用或延迟，任何编辑保存仍依赖仓储校验。事件发送失败不回滚已提交数据。脏草稿不会被静默覆盖，用户选择放弃后才重新读取数据库。当前只阻止应用内更新按钮，无法追溯阻止已经加载且没有本阶段代码的旧脚本写入，旧版本页面仍由数据库事务和过期快照校验保护。

测试覆盖交易、退款和分类的过期快照保存，删除保护，跨标签更新请求阻断，恢复事件通知，以及原有记账表单确认流程。浏览器人工验收需在 Chromium 和 WebKit 的 320、375、390、430px 视口、浅色及深色模式下验证两个标签页恢复、脏草稿保留、放弃重载、前后台切换、PWA 更新提示和离线启动。iPhone Safari、主屏幕 PWA 与 VoiceOver 仍需真机验收。

### Phase 2.2-C · 历史来源标记兼容（本轮已开发，待人工验收）

本阶段基于 `c3559f3f0fb60eda6ede3d55be8e8137aaa2a19d`，只处理 `defaultOrigin` 在旧数据库、旧页面和 JSON v1/v2/v3 之间的兼容边界。Dexie 保持 v5，JSON Schema 保持 v3，不增加表，不改变 19 个默认分类、交易、退款或备份格式。

- `src/domain/category.ts` 将 `defaultOrigin: 'v5'` 作为新增两项的来源标记，只有 ID、方向和规范化名称一致时才识别为新增默认分类。缺少标记的历史记录不反向猜测来源，保留原 ID、名称、图标、排序和启用状态，按自定义分类处理。旧页面改名留下的失配 v5 标记不再锁定分类，用户主动保存时按自定义分类清除失配标记。
- 未来或未知来源值不会被静默删除。`src/domain/ledger-integrity.ts` 将其报告为来源异常，标准备份和恢复预检拒绝写入，诊断备份保留原始值。编辑路径同样拒绝覆盖此类记录，避免把异常标记丢失。
- v1/v2/v3 备份缺少 `defaultOrigin` 时仍按旧格式恢复。只有缺失的新增默认 ID 且没有同方向同名占位时才补入带 `defaultOrigin: 'v5'` 的分类。旧页面已经写入同 ID 无标记分类时不升级其身份、不覆盖其数据。分类补齐继续复用 v5 的事务与幂等逻辑，交易和退款关联保持原值。

回归覆盖 `tests/unit/phase-2.2-c.test.ts`、`tests/unit/schema-migration-v5.test.ts` 和现有备份、分类管理测试，验证旧备份恢复、旧页面写回、标记失配、未知值拒绝、诊断保留和重复初始化。Phase 2.2-C 完成后仍需 Chromium/WebKit 和 iPhone Safari、主屏幕 PWA 的人工验收，之后再统一评审 Phase 2.2-A/B/C，不启动 Phase 3。
