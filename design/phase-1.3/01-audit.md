# Caelum Ledger PWA 功能完整性审计

> 审计对象：Caelum Ledger（云岫账本）v0.1.0，main 分支 HEAD `a5e3cac`（2026-12-11 17:56 +08:00）。
> 审计时间：2026-12-13（Asia/Shanghai）。
> 审计方式：只读代码审计 + `npm test` + 对线上站点做只读 GET 校验；**未运行 `npm run build`、未修改任何项目代码、未写 IndexedDB、未安装依赖、未执行 git add/commit/push**。
> 证据标准：每条结论都给出 `file:line` 或命令输出；无法用代码/命令证实的内容一律标注「未验证」，不凭记忆下结论。
> 交付物：本文件（`design/phase-1.3/01-audit.md`）为本次审计唯一写入文件。

---

## 0. 结论速览

- 这个 PWA 目前是**功能闭环的轻量离线记账原型**：单条账单的增、改、删、金额/日期校验、月度列表、月度统计、JSON 全量备份/恢复、CSV 导出、PWA 离线壳与深链恢复都已可用，仓储/备份层有较像样的单元测试（7 个文件、52 个用例全绿）。
- 但按「正式个人记账工具」的标准，仍**不能放心当作唯一账本**：数据保全链（备份可靠性、恢复安全网、存储持久化、iOS 独立模式）没有闭环；搜索/筛选、分类管理、年度统计、迁移策略等关键能力缺失或未产品化。
- 分类口径（本审计对 45 个功能点/发现的归类）：**已实现 17 项，缺失 8 项，缺陷 14 项，建议增强 6 项**。
- 缺陷分级：**P0 0 条，P1 4 条，P2 10 条**。P0 为 0 的理由见 C.1：正常单标签页使用路径下未发现必然的数据损坏、越权上传或安全漏洞；但 4 条 P1 都属于「不解决就不敢把全部身家记在这里」的问题。

---

## A. 四分类总表

### A.0 汇总

| 分类 | 条数 | 判定标准 |
|---|---:|---|
| 【已实现】 | **17** | 代码存在、用户有 UI 入口、逻辑可验证；有测试或可静态验证 |
| 【缺失】 | **8** | 产品层面完全没有实现，用户不可达 |
| 【缺陷】 | **14** | 已实现，但有 bug、边界漏洞、体验断裂或一致性/安全风险 |
| 【建议增强】 | **6** | 底层能力已存在或已具备条件，但没有产品化/没有 UI |
| 合计 | **45** | — |

> 说明：一个功能可以「已实现但带缺陷」。为避免重复计数，本表按**主要判定**归入一类；缺陷的详情在 C 节逐条展开，不再在 A 节重复。

### A.1 【已实现】17 项

| ID | 能力 | 用户可达路径 | 代码证据 |
|---|---|---|---|
| I1 | 新增账单（支出/收入、金额、分类、日期、备注） | 账本页 → 右下/底部「＋」或空态「记一笔」 → 记一笔 → 保存账单 | `src/views/RecordView.vue:65-85`、`src/views/record-save.ts:35-48`、`src/repositories/ledger.ts:9-15` |
| I2 | 编辑账单（保留 id / createdAt，更新 updatedAt） | 账本列表点按账单行 → 编辑账单 → 保存修改 | `src/views/LedgerView.vue:44`、`src/views/RecordView.vue:50-63,65-85`、`src/views/record-save.ts:22-33` |
| I3 | 删除账单（列表/编辑页两处入口 + 原生二次确认） | 列表行尾「×」或编辑页「删除」→ 确认 | `src/views/LedgerView.vue:27`、`src/views/RecordView.vue:87-96` |
| I4 | 金额输入与校验（整数分、>0、最多两位小数、9 位整数上限） | 记一笔页自定义数字键盘 | `src/domain/money.ts:1-38`、`src/views/RecordView.vue:26-38,115-139`、`src/repositories/ledger.ts:10` |
| I5 | 日期选择与未来日期拦截（本地日历 YYYY-MM-DD） | 记一笔页日期输入 | `src/domain/date.ts:1-22`、`src/views/RecordView.vue:33-37,126`、`src/repositories/ledger.ts:13` |
| I6 | 内置分类 + 按收支类型过滤 | 记一笔页分类网格；类型切换后只显示对应分类 | `src/domain/categories.ts:3-11`、`src/views/RecordView.vue:25,111-124`、`src/repositories/ledger.ts:17` |
| I7 | 月度账本列表（按日分组、倒序、本月收支/结余） | 底部「账本」tab | `src/views/LedgerView.vue:12-26,40-46`、`src/repositories/ledger.ts:8,19-22` |
| I8 | 月份切换（含历史月份浏览） | 账本/统计页标题行「‹ 月份 ›」 | `src/views/LedgerView.vue:26,40`、`src/views/StatisticsView.vue:11,14` |
| I9 | 月度支出分类占比统计 | 底部「统计」tab | `src/views/StatisticsView.vue:7-16` |
| I10 | JSON 全量备份导出（交易/分类/设置 + 版本号） | 设置 → 备份账本 | `src/services/backup.ts:138-141`、`src/views/SettingsView.vue:19-24,84` |
| I11 | JSON 恢复（严格校验 + 覆盖导入） | 设置 → 恢复账本 → 选文件 → 预览计数 → 确认恢复 | `src/services/backup.ts:86-157`、`src/views/SettingsView.vue:26-69,85,97-120` |
| I12 | 恢复事务原子性（三表 rw 事务，失败回滚） | 同 I11 | `src/services/backup.ts:146-153`、测试 `tests/unit/backup.test.ts:199-215` |
| I13 | CSV 导出（UTF-8 BOM、CRLF、全字段引号） | 设置 → 导出 CSV | `src/services/backup.ts:164-171`、`src/views/SettingsView.vue:86` |
| I14 | IndexedDB schema 与索引（v1） | 不可见（应用启动即建库） | `src/repositories/db.ts:9-16` |
| I15 | PWA manifest 基础字段 + 图标 | 浏览器安装入口/主屏幕图标 | `vite.config.ts:13-21`、`index.html:8-14`、`public/icons/`（实测 32/180/192/512 PNG） |
| I16 | Service Worker 预缓存、离线壳、导航回退、GitHub Pages 深链 404 恢复 | 首次联网加载后离线打开；直接访问 /record 等深链 | `vite.config.ts:10-22`、`src/main.ts:12-18`、`src/router/github-pages.ts:11-25`、`public/404.html:17-34` |
| I17 | iOS 基础适配（viewport-fit、安全区、16px 输入防缩放、暗色模式） | iOS Safari / 主屏幕 Web App 打开 | `index.html:5,12-14`、`src/App.vue:69-82`、`src/styles/base.css:1`、`src/views/RecordView.vue:169-170` |

### A.2 【缺失】8 项

| ID | 缺失能力 | 现状 | 证据 |
|---|---|---|---|
| M1 | 关键字搜索（备注/分类/金额） | 账本页只有月份切换，无搜索框、无搜索函数 | 全仓库检索 search/keyword/搜索 只命中路由 location.search 等无关位置；`src/views/LedgerView.vue:40-46` 模板无输入框 |
| M2 | 多条件筛选（类型/分类/金额区间/日期范围） | 仅支持按「月」过滤；仓储层只有 list(month?) | `src/repositories/ledger.ts:8`、`src/views/LedgerView.vue:25-27,40` |
| M3 | CSV 导入 | 只有导出按钮；README 明确写「CSV 目前只支持导出」 | `src/views/SettingsView.vue:82-87`、`README.md:70`、`src/services/backup.ts:164-171` |
| M4 | 删除撤销 / 回收站 | 删除只有原生 confirm()，确认后硬删除，无 undo | `src/views/LedgerView.vue:27`、`src/views/RecordView.vue:87-96`、schema 中无回收站表 `src/repositories/db.ts:11-15` |
| M5 | 存储持久化申请与容量/用量感知（navigator.storage.persist()/estimate()） | 全仓库未调用 | 全仓库检索 persist/estimate/navigator.storage 未命中；`src/repositories/db.ts` 无相关逻辑 |
| M6 | 多标签页数据同步与冲突处理 | 无 BroadcastChannel/storage 事件/liveQuery；各标签页内存状态互不感知 | 检索 BroadcastChannel/storage/liveQuery 未命中；`src/views/LedgerView.vue:25` 仅在组件挂载时加载 |
| M7 | 表单草稿与未保存离开提醒 | 无 beforeunload、无草稿持久化；刷新/返回即丢输入 | `grep 'beforeunload' src` 命中 0；`src/views/RecordView.vue:98` 仅 onMounted(load) |
| M8 | 离线状态提示 / 离线就绪反馈 | 无 online/offline 监听，无「已可离线使用」提示 | 检索 online/offline 只命中 App.vue 的更新错误文案与 PWA 相关注释，无 navigator.onLine 逻辑 |

### A.3 【缺陷】14 项

| ID | 级别 | 缺陷摘要 | 根因位置 |
|---|---|---|---|
| D1 | P2 | 恢复「空备份」后分类库被清空，记一笔页无分类可选、保存按钮禁用，刷新后才重新播种内置分类 | `src/services/backup.ts:147-152`、`src/repositories/db.ts:20-23`、`src/views/RecordView.vue:25,38,123` |
| D2 | P1 | 恢复是覆盖式且**没有恢复前自动安全备份/撤销**，一次误选文件即丢失当前全部账本 | `src/views/SettingsView.vue:52-69,102`、`src/services/backup.ts:147-152` |
| D3 | P1 | iOS/主屏幕独立模式下 Blob 下载无兜底、无真机验证；成功提示与实际是否落盘无关，而备份是唯一恢复手段 | `src/services/backup.ts:159-162`、`src/views/SettingsView.vue:19-24,84`（平台行为未验证） |
| D4 | P1 | 数据库 schema 与备份格式都只有版本 1，没有迁移/升级策略；未来升级可能打不开旧库或导不进旧备份 | `src/repositories/db.ts:11-16`（仅 version(1)，无 upgrade）、`src/services/backup.ts:6,89` |
| D5 | P1 | GitHub Pages 项目站点与 mycherish.github.io 下其他站点**同源**；IndexedDB 按 origin 隔离，其他同源页面理论上可读取账本；页面无 CSP | `src/repositories/db.ts:10`（DB 名 caelum-ledger）、`README.md:65`、`index.html:1-16`（无 CSP meta） |
| D6 | P2 | 备份导出不是原子快照：三张表用 Promise.all 各自独立读取，并发写时可能导出不一致数据 | `src/services/backup.ts:139` |
| D7 | P2 | 初始化播种存在竞态：先 count() 再 open()；首次访问同时开两个标签页可能双双播种，后者 ConstraintError 导致应用停在「账本初始化失败」 | `src/repositories/db.ts:20-23`、`src/main.ts:19-22` |
| D8 | P2 | PWA 更新流程：成功路径不清 8 秒计时器，可能误报「更新未完成」；注册失败时提示条无操作按钮，只能手动刷新 | `src/App.vue:16-48,60-65` |
| D9 | P2 | 未知路由无兜底：404.html 会把任意未知路径还原成应用路径，但 Router 没有 catch-all，最终只剩 header/tabbar 的空壳 | `src/main.ts:15-18`、`public/404.html:22-33` |
| D10 | P2 | 异常处理与反馈不一致：列表删除无 catch、Ledger/Statistics 的 load() 无错误态、CSV 导出无任何提示、备份/CSV 异常未捕获、删除用阻塞式 confirm() | `src/views/LedgerView.vue:25,27,29-36`、`src/views/StatisticsView.vue:12`、`src/views/SettingsView.vue:19-24,86`、`src/views/RecordView.vue:89` |
| D11 | P2 | 备份校验边界不足：不校验未来日期、备注/分类名长度、数组规模、文件大小、exportedAt 可解析性、ID 格式；无大小上限，超大 JSON 会阻塞主线程 | `src/services/backup.ts:44-59,86-126`、`src/views/SettingsView.vue:34` |
| D12 | P2 | 编辑「已停用/已不存在分类」的账单时，分类不在网格中但 categoryId 仍保留，保存按钮可用，等于静默保存一个用户看不见的分类 | `src/views/RecordView.vue:25,38,54-62,123`、`src/services/backup.ts:61-74`（允许 isActive:false 导入） |
| D13 | P2 | CSV 导出金额用浮点除法 (amount/100).toFixed(2)；不含 ID/类型码，无法回导；备注以 = 等开头时存在电子表格公式注入风险 | `src/services/backup.ts:168-170` |
| D14 | P2 | 备份文件名用 UTC 日期（本地凌晨导出会显示前一天）；设置页版本号硬编码 v0.1.0，将来易与 package.json 漂移 | `src/views/SettingsView.vue:21,90`、`package.json:4` |

### A.4 【建议增强】6 项

| ID | 能力 | 现有基础 | 缺口 |
|---|---|---|---|
| S1 | 分类管理（增/改/图标/排序/停用/删除） | 仓储层已有 saveCategory，Category 模型含 icon/sortOrder/isActive，默认分类完整 | saveCategory 无任何调用方、无 UI、无测试；用户无法自定义分类 |
| S2 | 年度/全周期统计与趋势 | ledgerRepository.list() 不传 month 即可返回全量数据；totals 也已有聚合逻辑 | 统计页只做「单月支出分类占比」；无年度、全周期、收入分类、趋势/环比 |
| S3 | 桌面键盘金额输入 / 粘贴 | 已有自定义数字键盘与 applyAmountKey 纯函数 | 金额展示是 div，无输入框、无 keydown 绑定，桌面端只能逐个点按钮 |
| S4 | AppSettings 设置项产品化 | AppSettings 类型、settings 表、备份/恢复都已支持 settings | 应用内没有任何读写 settings 的 UI；表目前恒为空 |
| S5 | 自动备份 / 备份年龄提醒 | JSON 备份能力完整 | 无自动导出、无「上次备份时间」、无过期提醒；设置页只有一句静态建议 |
| S6 | PWA 安装与 iOS 启动体验增强 | manifest/SW/图标/基础 meta 已具备 | manifest 缺 id/purpose: maskable/screenshots/shortcuts；无安装引导；无 iOS 启动图；深色模式未同步 theme-color |

---

## B. 逐项审计

### B1. 账单新增、编辑、删除

**现状判定**：核心 CRUD 闭环【已实现】（I1-I3、I4、I5）；删除安全网缺失（M4），并存在错误处理与停用分类编辑问题（D10、D12）。

**代码证据**
- 新增/编辑统一走 saveRecord：`src/views/record-save.ts:35-48`；编辑时 id = draft.editingId || createId()、createdAt = draft.createdAt || now（`record-save.ts:22-33`）。
- 编辑入口：`src/views/LedgerView.vue:44` 点击行 router.push({ path:'/record', query:{ id:item.id } })；加载见 `src/views/RecordView.vue:50-63`，找不到账单时显示「账单不存在或已被删除」（`RecordView.vue:55`）。
- 删除：列表 `LedgerView.vue:27`、编辑页 `RecordView.vue:87-96`，均使用 confirm()；编辑页有 try/catch，列表页没有。
- 仓储层二次校验：金额安全整数且 >0、类型合法、分类非空、日期合法、备注 trim（`src/repositories/ledger.ts:9-15`）。
- 金额规则：parseYuan 正则最多 9 位整数 + 2 位小数（`src/domain/money.ts:1-7`），isValidAmountFen 要求安全整数 >0（`money.ts:9-11`）。
- 未来日期拦截在 UI 层：`src/views/RecordView.vue:33-37,126`；仓储层只校验日期格式，不拒绝未来日期（`ledger.ts:13`）。

**用户可达路径**：账本 tab →「记一笔」；点击列表行编辑；列表「×」/编辑页「删除」。

**边界与风险**
- 删除不可撤销，也没有回收站；误删后只能靠备份恢复（M4）。
- 列表删除没有异常捕获（`LedgerView.vue:27`），IndexedDB 删除失败时页面无反馈。
- 备注 maxlength=100 只是 UI 约束（`RecordView.vue:127`）；仓储/备份导入不限制长度。
- 桌面端无法用键盘直接输入金额或粘贴（S3）。
- 编辑时若分类已停用/不存在，分类网格不显示该项但 categoryId 仍有效，canSave 只判断非空（`RecordView.vue:38`），见 D12。

**测试覆盖**：`tests/unit/record-save.test.ts` 6 例覆盖新建/编辑/ID 生成失败/保存失败/跳转失败；`tests/unit/ledger.test.ts` 6 例覆盖创建、更新不重复、删除、关库重开、非法金额/日期；`tests/unit/money.test.ts` 8 例、`date.test.ts` 3 例。**没有组件级测试**（无 @vue/test-utils/jsdom），列表删除、编辑回填、未来日期 UI 均未自动化。

### B2. 分类管理

**现状判定**：内置分类可用【已实现】（I6）；分类管理本身【建议增强】（S1），不是「已实现」。仓储层有 saveCategory 但没有任何 UI 调用，属于死代码。

**代码证据**
- 默认分类 8 支出 + 5 收入（`src/domain/categories.ts:3-11`），启动时若 categories 为空则播种（`src/repositories/db.ts:20-23`）。
- 仓储层有 saveCategory: (item) => db.categories.put(item)（`src/repositories/ledger.ts:18`），全仓库无调用方；测试也未覆盖。
- 记一笔只显示 type 匹配且 isActive 的分类（`src/views/RecordView.vue:25`）；账本/统计按 ID 查名称，找不到回退「其他」/「已删除分类」（`LedgerView.vue:24`、`StatisticsView.vue:9`、`backup.ts:169`）。
- 设置页没有分类入口（`src/views/SettingsView.vue:82-92` 只有备份/恢复/CSV/关于）。

**用户可达路径**：只有「记一笔」页分类网格和统计页分类名；无新增/重命名/排序/停用/删除入口。

**边界与风险**
- 用户无法适配自己的记账习惯（如「宠物」「通勤」），只能接受 13 个内置分类。
- 分类管理缺失使 isActive 永远为 true（除导入备份外），D12 的停用分类场景目前主要由外部备份触发。
- 未来若加分类删除，必须处理历史账单的引用完整性；当前备份校验要求每条账单的分类都存在（`backup.ts:119-123`），可作为约束基础。

**测试覆盖**：仅 `tests/unit/ledger.test.ts:27-30` 验证内置分类播种数量（8/5）；无分类 CRUD 测试（因为无实现）。

### B3. 搜索和筛选

**现状判定**：**关键字搜索【缺失】（M1），多条件筛选【缺失】（M2）**。当前只有月份切换（I8）。

**代码证据**
- `grep -RIn 'search|filter|keyword|query|筛选|搜索' src` 只命中：路由 location.search（`src/router/github-pages.ts:3,12,14`）、route.query（`LedgerView.vue:31,33`、`RecordView.vue:52`）、CSS backdrop-filter、以及 filter(category => category.isActive) 这类数组过滤，**没有用户搜索/筛选逻辑**。
- 账本列表模板只有标题、月份切换、汇总、分组列表（`src/views/LedgerView.vue:40-46`）。
- 仓储层只有 list(month?) 和 categories(type?)（`src/repositories/ledger.ts:8,17`），没有按类型/分类/金额/备注查询的方法。

**用户可达路径**：无入口。

**边界与风险**
- 账本只能在「当前月」内滚动查看；跨月查一笔账要逐月点；数据量增长后检索成本高。
- list(month?) 不传 month 已支持全量读取（`ledger.ts:8`），但 UI 从不这样调用；可作为 S2 的基础。
- 无搜索也意味着金额、备注无法反查，丢失「找一笔旧账」这一记账工具的核心场景之一。

**测试覆盖**：无（功能不存在）。

### B4. 收支统计

**现状判定**：月度汇总 + 月度支出分类占比【已实现】（I7、I9）；年度/全周期/趋势/收入分类【建议增强】（S2）。

**代码证据**
- 统计页数据：rows = ledgerRepository.list(month)，expense/income 用 reduce 求和，ranking 只统计 type==='expense'（`src/views/StatisticsView.vue:7-10`）。
- 账本页汇总：ledgerRepository.totals(month)（`src/views/LedgerView.vue:25`），仓储实现 between(month + '-01', month + '-31') + reduce（`src/repositories/ledger.ts:19-22`）。
- 统计页模板：总支出/总收入/结余 + 支出分类进度条（`StatisticsView.vue:14-16`）。

**用户可达路径**：底部「统计」tab → 切月份。

**边界与风险**
- 只有「月」维度：无年度、全周期、同比/环比、日趋势。
- 只有支出分类：收入没有分类构成；分类占比四舍五入后总和不一定 100%（`StatisticsView.vue:16`）。
- 无图表库/趋势图；无统计导出。
- 数据加载失败时 onMounted(load) 无 catch（`StatisticsView.vue:12`），页面会显示 0 而不是错误态（D10）。

**测试覆盖**：`tests/unit/ledger.test.ts:36-38` 覆盖月度 totals；统计组件、分类排序、占比计算均无组件测试。

### B5. JSON 备份和恢复

**现状判定**：导出【已实现】（I10）、恢复校验与事务【已实现】（I11、I12）；恢复安全网（D2）、导出快照原子性（D6）、版本迁移（D4）、校验边界（D11）为【缺陷】。

**代码证据**
- 导出：createBackup 同时读 transactions/categories/settings，带 format/schemaVersion/exportedAt（`src/services/backup.ts:138-141`），下载见 downloadFile（`backup.ts:159-162`）。
- 校验：格式/版本/三数组、交易字段、金额 >0 安全整数、日期 isValidLocalDate、分类字段、设置项、重复 ID/key、引用完整性、分类与收支类型一致（`backup.ts:86-126`）。
- 恢复：validateBackup 在写事务前执行（`backup.ts:144`）；db.transaction('rw', ...) 内 clear 三表再 bulkAdd（`backup.ts:146-153`）；失败回滚并抛「原账本已保留」（`backup.ts:154-156`）。
- UI：恢复前显示备份/当前账单数与分类数，空备份必须勾选确认（`SettingsView.vue:102-112`），明确文案「恢复会覆盖当前账本，不会合并」（`SettingsView.vue:102`）。
- 备份文件名：caelum-ledger-日期.json，其中日期来自 new Date().toISOString().slice(0,10)（`SettingsView.vue:21`），是 UTC 日期（D14）。

**用户可达路径**：设置 → 备份账本（下载 JSON）；设置 → 恢复账本（文件选择 → 预览 → 确认恢复/取消）。

**边界与风险**
- 恢复覆盖是明确的，但**没有自动先导出当前账本**；误选一个旧备份就把现有数据清空，仅靠用户自觉先备份（D2）。
- 空备份恢复后分类为空，当前会话无法记新账（D1）。
- 三表并行读取不是一致性快照（D6）。
- 校验强度：对字段/引用/重复项较严谨，但没有大小/长度上限、未来日期、ID 格式、exportedAt 可解析性校验；无签名/加密，不能防篡改，只适合「恢复自己导出的文件」（D11）。
- 版本只有 1，无升级迁移（D4）。
- 恢复失败的信息是统一文案，具体原因不暴露；对普通用户可接受，但排障困难。

**测试覆盖**：`tests/unit/backup.test.ts` 18 例，覆盖有效备份不写库、覆盖恢复、round-trip、空/畸形/版本不兼容、缺字段、金额/日期/类型/引用/重复 ID、校验失败不修改、写失败回滚、导入后 totals、关库重开、空备份服务层允许。**未覆盖**：空备份后的分类再播种、恢复前安全备份（不存在）、超大文件、下载/反馈、UI 对话框。

### B6. CSV 导入和导出

**现状判定**：导出【已实现】（I13）；导入**完全缺失**（M3）。

**代码证据**
- 导出：db.transactions.orderBy('date').toArray() + 分类名映射 + 全字段加引号 + BOM + CRLF（`src/services/backup.ts:164-171`）；字段为「日期,类型,金额(元),分类,备注」。
- 入口：设置 → 导出 CSV（`src/views/SettingsView.vue:86`）。
- README 明确「CSV 目前只支持导出，暂不支持导入」（`README.md:70`）。
- 全仓库无 CSV 解析代码（`grep -RIn 'csv' src` 只命中导出）。

**用户可达路径**：设置 → 导出 CSV；无导入入口。

**边界与风险**
- 导出含全部日期、全部账目，不支持「只导当前月/筛选结果」。
- 无 ID/类型码/时间戳列，**无法回导**（将来做 CSV 导入时需要额外约定）。
- 金额用 (amount/100).toFixed(2) 浮点展示（D13）；CSV 注入风险（备注以 = 开头）。
- CSV 导出无成功提示、无异常捕获（D10）。
- 文件名固定 caelum-ledger.csv，重复导出依赖浏览器自动改名。

**测试覆盖**：无。exportCsv 与 downloadFile 均未被测试引用。

### B7. IndexedDB 数据安全

**现状判定**：schema/索引【已实现】（I14）；恢复事务原子性【已实现】（I12）；迁移策略【缺陷】（D4）；持久化/配额【缺失】（M5）；多标签页一致性【缺失】（M6）；播种竞态【缺陷】（D7）。

**代码证据**
- DB 名 caelum-ledger，v1 schema：transactions: 'id, type, categoryId, date, [date+type]'、categories: 'id, type, sortOrder, isActive'、settings: 'key'（`src/repositories/db.ts:9-16`）。
- 启动播种：if (await db.categories.count() === 0) await db.categories.bulkAdd([...DEFAULT_CATEGORIES])，然后 db.open()（`db.ts:20-23`）。
- 单条写入/删除：db.transactions.put(...) / delete(id)（`src/repositories/ledger.ts:9-16`）——单请求原子；恢复是三表事务（`backup.ts:146-153`）。
- `grep 'persist(|estimate(|navigator.storage|BroadcastChannel|storage|liveQuery' src` 命中 0（见 A.2 M5/M6）。

**用户可达路径**：无直接入口；由所有页面在后台读写。

**边界与风险**
- 未来加 schema v2 时没有 upgrade() 处理；Dexie 版本升级需要显式迁移，当前代码没有迁移样板、没有迁移测试（D4）。
- 无 navigator.storage.persist()：浏览器/系统可在存储压力下清理数据；Safari 的清理策略在此环境是否触发**未验证**，但代码层没有任何降低风险的措施（M5）。
- 无 estimate()：用户看不到用量，容量将满时也没有预警；QuotaExceededError 仅通过 saveRecord 的 error.message 原样显示（`src/views/record-save.ts:45`），可能是英文技术文案。
- 同源风险见 D5：GitHub Pages 项目站点共享 origin，博客站等同源页面理论上可访问该 DB；当前 index.html 无 CSP。
- 多标签页：Dexie 会串行化写事务，但 UI 不做同步；恢复后旧标签页再编辑旧账单会把已清除的记录 put 回来（M6 + D2 的组合场景）。

**测试覆盖**：`tests/unit/ledger.test.ts:54-59` 关库重开、`backup.test.ts:199-215` 写失败回滚、`backup.test.ts:230-240` 关库重开。无多标签页、容量、迁移、版本升级测试。

### B8. PWA 安装、离线、更新

**现状判定**：manifest/图标/预缓存/离线壳/深链恢复【已实现】（I15、I16）；更新流程【缺陷】（D8）；安装增强【建议增强】（S6）；离线状态提示【缺失】（M8）。

**代码证据**
- VitePWA：registerType:'prompt'、injectRegister:null、includeManifestIcons:false（`vite.config.ts:9-12`）；manifest 见 `vite.config.ts:13-21`；Workbox 预缓存 `**/*.{js,css,html,svg,png,ico,woff2}` + navigateFallback:'index.html' + cleanupOutdatedCaches:true（`vite.config.ts:22`）。
- 注册与更新：useRegisterSW（`src/App.vue:16-28`），页面可见时 registration.update()（`App.vue:18-23`），更新按钮 updateServiceWorker(true)（`App.vue:30-48`）。
- 构建产物验证：`dist/sw.js` 预缓存 index.html、404.html、icons、assets、manifest，并 createHandlerBoundToURL("index.html")；注册路径为 /caelum-ledger/sw.js、scope /caelum-ledger/（本地 `dist/assets/index-C6GQh9vc.js` 中可见，与线上一致）。
- 线上 GET 校验（2026-12-13）：/ 200；manifest.webmanifest 200；sw.js 200；直接访问 /record 返回 404（GitHub Pages 预期）且响应体为 public/404.html 内容；本地 dist 与线上 JS/CSS/sw/manifest 的 SHA-256 完全一致。

**用户可达路径**：浏览器菜单/分享 → 安装或添加到主屏幕；离线后打开；更新提示条。

**边界与风险**
- 首次加载必须联网；SW 安装完成后应用壳可离线（`README.md:73-74` 也这样声明）。
- 更新检查只发生在启动注册与页面重新可见时；没有周期检查、没有手动「检查更新」入口（D8）。
- 开发服务器不启用 SW（未配置 devOptions），离线/更新只能在 npm run preview 或线上验证。
- 离线状态无任何提示（M8）；用户不知道当前数据是否已落盘、是否已可离线。

**测试覆盖**：仅 `tests/unit/github-pages.test.ts` 5 例覆盖 404 重定向解码；SW/manifest/离线/更新无自动化测试，也无浏览器 e2e。

### B9. iOS Safari 与主屏幕 Web App 兼容性

**现状判定**：基础 meta、安全区、防缩放、暗色模式【已实现】（I17）；下载兜底【缺陷/未验证】（D3）；启动图、深色状态栏、安装引导【建议增强】（S6）；存储隔离/键盘遮挡等**未验证**。

**代码证据**
- viewport 含 viewport-fit=cover（`index.html:5`）；apple-touch-icon 180（`index.html:11`）；apple-mobile-web-app-capable/status-bar-style/title（`index.html:12-14`）。
- 安全区：env(safe-area-inset-top/bottom) 用于 app-shell、tabbar、floating-add、record footer（`src/styles/base.css:1`、`src/App.vue:69-82`、`RecordView.vue:195-200`）。
- 输入框 16px 防聚焦缩放（`src/views/RecordView.vue:169-170`）；暗色模式媒体查询（`src/styles/base.css:1`、`App.vue:78-81`、`RecordView.vue:211-217`）。
- 下载：Blob + <a download> + 立即 revokeObjectURL（`src/services/backup.ts:159-162`）。iOS Safari/独立模式的 Blob 下载行为**未真机验证**；代码没有 share/文件系统/复制文本等兜底。
- 键盘遮挡、存储容器是否与 Safari 共享、是否受 7 天清理策略影响：**未验证**（没有真机/测试报告）。

**用户可达路径**：Safari 打开线上地址 → 分享 → 添加到主屏幕 → 主屏幕启动。

**边界与风险**
- 备份是唯一恢复手段，而下载发生在 iOS 上；若无兜底/无真机验证，风险等级应为 P1（D3）。
- 无启动图（apple-touch-startup-image 未设置），冷启动白屏体验一般。
- theme-color 固定浅色 #f6f6f3（`index.html:6`），暗色模式下状态栏与页面不一致。
- 记录页 100dvh（`App.vue:71-72`）在 iOS 15.4+ 可用；更老版本缺少兜底（base.css 的 app-shell 只有 100dvh）；项目未声明支持的 iOS/Safari 版本（无 browserslist/engines，`package.json` 无该字段）。
- 表单无离开提醒（M7），iOS 返回手势/刷新可能丢失输入。

**测试覆盖**：无（无真机测试、无 e2e；CSS/meta 只能静态审查）。

---

## C. 缺陷清单

> 分级定义：P0 = 会直接造成不可恢复数据丢失、越权数据泄露或核心流程必然失败；P1 = 高风险/正式使用前必须解决；P2 = 边界/体验/一致性问题，可排期。
> 本清单与 A.3 的 D1-D14 一一对应；A.2/A.4 的缺失与建议项不计入缺陷分级。

### C.1 P0 — 0 条

理由：正常单标签页的增删改查路径没有发现必然的数据损坏；写操作均为单请求事务，恢复有跨三表事务且失败回滚有测试（`backup.test.ts:199-215`）；代码无网络上传、无 v-html/innerHTML/eval（grep 0），本地数据不会被主动外发。当前风险集中在「数据保全链」和 iOS 平台行为，按 P1 处理。

### C.2 P1 — 4 条

#### D2（P1）恢复覆盖式且无自动安全备份/撤销

- **现象**：用户在「恢复账本」中选中一个旧/错误 JSON 并确认后，当前全部账单、分类、设置被清空并替换；应用没有自动导出当前账本作为安全副本，也没有「撤销恢复」。
- **根因**：restoreBackup 在事务中直接 clear 三表（`src/services/backup.ts:147-152`）；confirmRestore 只做计数展示与确认，没有先调用 createBackup（`src/views/SettingsView.vue:52-69`）；UI 文案明确「覆盖，不会合并」（`SettingsView.vue:102`）。
- **影响面**：整个账本；最坏情况是用户唯一的账本被一个空/旧备份覆盖，且没有旧数据副本。
- **复现**：旧备份准备好 → 记 10 笔 → 设置 → 恢复账本 → 选旧备份 → 确认 → 当前 10 笔消失，无撤销入口。
- **修复建议**：确认恢复前自动生成当前账本的安全备份（下载或保留可回滚快照），或在恢复事务前把旧数据写入独立 store；提供「撤销本次恢复」；恢复后展示前后差异摘要。

#### D3（P1）iOS/独立模式下载无兜底、成功提示不可靠

- **现象**：备份/CSV 通过 Blob + 临时 <a download> 触发下载，点击后立即 URL.revokeObjectURL，且 <a> 未挂载到 DOM；在 iOS Safari 或主屏幕 Web App 中是否真正落盘**未验证**。UI 在调用后无条件提示「备份文件已生成」（`SettingsView.vue:22`），无法区分下载成功/被拦截。
- **根因**：`src/services/backup.ts:159-162`；`src/views/SettingsView.vue:19-24` 无 try/catch、无下载结果校验、无 iOS 兜底。
- **影响面**：备份是唯一恢复手段；如果 iPhone 用户无法可靠导出文件，等于没有备份能力。CSV 导出同理。
- **复现**：iPhone Safari / 添加到主屏幕 → 设置 → 备份账本 → 观察是否出现下载/是否可在「文件」中找到；当前无真机结果（**未验证**）。
- **修复建议**：真机验收下载路径；增加 navigator.share/文件系统/复制到剪贴板等兜底；延迟 revoke 并挂载 anchor；给出可验证的成功/失败反馈；在 iOS 上提供「如何保存备份」的说明。

#### D4（P1）数据库 schema 与备份格式无迁移策略

- **现象**：数据库只有 version(1)（`src/repositories/db.ts:11-16`），没有 upgrade()、没有版本变更处理；备份只接受 schemaVersion === 1（`src/services/backup.ts:6,89`），无旧版本兼容/新版本迁移。
- **根因**：架构上只实现了第一版，没有为后续字段/索引/表变更预留迁移路径；也没有迁移测试。
- **影响面**：任何未来版本升级都可能让老用户打不开库或无法恢复旧备份；对「正式记账工具」是长期致命项。
- **复现**：当前版本无法复现（需要未来 schema 变更）；属于设计缺口，证据为代码只有 v1。
- **修复建议**：在 db.version(2).stores(...).upgrade(tx => ...) 中保留数据；备份 schemaVersion 增加向后兼容读取/迁移；为迁移写升级测试；在发布流程中固定「迁移前自动备份」策略。

#### D5（P1）GitHub Pages 同源数据边界风险 + 无 CSP

- **现象**：应用部署在 https://mycherish.github.io/caelum-ledger/，IndexedDB 按 origin 隔离——mycherish.github.io 下所有项目站点（包括博客仓库及其他 Pages 项目）共享同一 origin。任意同源页面都可以按数据库名 caelum-ledger 打开并读取/修改账本；当前 index.html 没有 CSP meta，GitHub Pages 也无法设置自定义响应头。
- **根因**：`src/repositories/db.ts:10`（固定 DB 名）；部署形态决定的同源边界；`index.html:1-16` 无 CSP；README 只提示了开发地址与线上地址之间的 origin 隔离（`README.md:65`），没有提示同源 Pages 站点风险。
- **影响面**：隐私/完整性风险；若同 origin 下任一站点被注入恶意脚本，账本数据可被读取或篡改。对「私密账本」的承诺是实质性削弱。
- **复现**：在 mycherish.github.io 同源的任意项目页面控制台执行 indexedDB.open('caelum-ledger') 即可枚举/读取（需同源；本地审计未执行任何写操作）。**未验证**具体浏览器策略差异，但同源可访问是 IndexedDB 标准行为。
- **修复建议**：为账本使用独立 origin（自定义域名/子域）或重新评估 GitHub Pages 项目站点方案；至少给 index.html 加严格 CSP 并禁止第三方脚本；在 README/设置页明确同源风险；长期可考虑加密存储。

### C.3 P2 — 10 条

#### D1（P2）恢复空备份后分类为空、当前会话无法记账

- **现象**：恢复一个合法但 categories: [] 的空备份后，分类表被清空；「记一笔」页分类网格为空，categoryId 为空，保存按钮始终禁用；只有刷新页面（重新执行 initializeDatabase 播种）才恢复。
- **根因**：UI 允许空备份并要求额外勾选（`src/views/SettingsView.vue:108-112`），服务层也允许空备份（测试 `tests/unit/backup.test.ts:242-250`）；restoreBackup 清空 categories（`backup.ts:147-152`）；内置分类只在启动时播种（`db.ts:20-23`）；记一笔页只读取现有分类（`RecordView.vue:25,38,123`）。
- **影响面**：恢复空备份后的当前会话无法新增账单；用户可能误以为应用损坏。
- **复现**：备份一个账本 → 编辑 JSON 把 transactions/categories/settings 都设为 [] → 设置 → 恢复 → 记一笔 → 分类区空、保存禁用 → 刷新后恢复。
- **修复建议**：恢复事务结束后若 categories 为空则在同一流程播种默认分类；或在记一笔页检测空分类并提供「恢复默认分类」；或在 UI 禁止恢复「分类为空」的备份（与「允许清空」的产品决策二选一）。

#### D6（P2）备份导出不是原子快照

- **现象**：createBackup 用 Promise.all([transactions.toArray(), categories.toArray(), settings.toArray()]) 三个独立读操作（`src/services/backup.ts:139`），不是同一 Dexie 事务。若另一标签页在这期间修改分类/账单，导出的 JSON 可能内部不一致（例如账单引用了刚被删的分类），随后恢复会因引用校验失败。
- **根因**：读操作未包在 db.transaction('r', ...) 中。
- **影响面**：多标签页/后台写入时的备份可靠性；概率低但一旦发生就是「备份不能恢复」。
- **复现**：两个标签页：A 正在导出（大数据量耗时窗口），B 删除/修改分类；需要精确时序，**未实际复现**，由代码结构判断。
- **修复建议**：三表读取放进同一个只读事务；导出后可选做一次自校验（重新 parse/validate）再提示成功。

#### D7（P2）初始化播种多标签页竞态

- **现象**：首次访问时若同时打开两个标签页，两个 initializeDatabase() 都可能先读到 categories 为空，再同时 bulkAdd 相同主键分类；后写者抛 ConstraintError，`src/main.ts:19-22` 捕获后显示「账本初始化失败，请刷新页面重试」。
- **根因**：count() 与 open() 顺序反置，且播种检查与写入不在同一事务（`src/repositories/db.ts:20-23`）；没有冲突容错。
- **影响面**：首次使用的边缘场景；刷新即可恢复，但体验差且可能让用户以为数据坏了。
- **复现**：清空站点数据 → 同时打开两个 /caelum-ledger/ 标签页（未初始化状态）；**未实际复现**（需要并发时序，代码结构可证）。
- **修复建议**：先 await db.open()，再在 db.transaction('rw', db.categories, ...) 中检查并播种；捕获 ConstraintError 视为已播种；初始化失败时提供重试而非只显示静态文本。

#### D8（P2）PWA 更新流程状态机/计时器缺陷

- **现象**：applyUpdate 设置 8 秒定时器，成功路径没有 clearTimeout；如果 updateServiceWorker(true) 完成但页面刷新被延迟/未发生，会在 8 秒后把 updating 置回 false 并显示「更新未完成，请手动刷新页面」。另外 onRegisterError 只设置 updateError，提示条中没有按钮（按钮是 v-if="needRefresh"，`App.vue:62`），用户只能自己刷新。
- **根因**：`src/App.vue:34-47`（timer 只在 catch 清理，成功路径未清理）；`App.vue:60-65`（错误态无重试/关闭）。
- **影响面**：误导性错误、更新流程体验断裂；正常刷新后通常可恢复。
- **复现**：制造新 SW（发布一次）→ 打开旧版本 → 等提示 → 点「立即更新」→ 构造刷新被阻止/延迟（或 waiting worker 状态异常）→ 8 秒后看到错误文案。**未在真机复现**。
- **修复建议**：成功路径清理 timer 并避免误报；为注册失败提供「重试」；更新前先 registration.update() 并在无 waiting worker 时给出明确提示；增加更新流程 e2e/手动验收清单。

#### D9（P2）未知路由空白页

- **现象**：直接访问 /caelum-ledger/nonexistent（或旧书签、拼错路径）会经 404.html 还原为应用路径，但 Router 只有 /、/record、/statistics、/settings 四条路由（`src/main.ts:15-18`），没有 /:pathMatch(.*)* 兜底；结果是 header/tabbar 还在，内容区空白。
- **根因**：`src/main.ts:15-18` 缺 catch-all；`public/404.html:22-33` 对未知非静态路径一律还原。
- **影响面**：用户困惑、看起来像应用坏了；不影响已有数据。
- **复现**：浏览器直接打开 https://mycherish.github.io/caelum-ledger/not-a-route → 跳转后内容空白。
- **修复建议**：增加 404 路由页（返回账本/提示链接），或在 404.html 只还原合法路由前缀。

#### D10（P2）异常处理与反馈不一致

- **现象**：
  - 列表删除：`LedgerView.vue:27` 直接 await ledgerRepository.remove(id)，无 catch；失败时无反馈。
  - 账本/统计加载：onMounted(load)（`LedgerView.vue:29-30`、`StatisticsView.vue:12`）没有 .catch，DB 读取失败会显示空列表/0 汇总，而不是错误态。
  - CSV 导出：`SettingsView.vue:86` 直接绑定 exportCsv，无成功提示、无 try/catch；createBackup 失败时 backup() 也没有 catch（`SettingsView.vue:19-24`）。
  - 删除使用阻塞式原生 confirm()（`RecordView.vue:89`、`LedgerView.vue:27`），无自定义对话框/撤销。
- **根因**：异常处理只覆盖了保存/恢复主路径，列表/导出/加载路径遗漏；UI 反馈未统一。
- **影响面**：失败静默、用户误以为操作成功或数据为空；删除误触不可逆。
- **复现**：在浏览器 DevTools 中让 IndexedDB 请求失败（或关闭数据库后点击删除/导出），观察控制台 unhandled rejection 与页面无提示。
- **修复建议**：统一封装「加载/写操作」错误处理与 toast；CSV/备份增加成功/失败反馈；删除改为应用内对话框并支持撤销（配合 M4）。

#### D11（P2）备份校验边界不足

- **现象**：validateBackup 校验了结构、类型、金额、日期格式、重复 ID/key、引用关系（`src/services/backup.ts:86-126`），但：
  - 不拒绝未来日期（validateTransaction 只调用 isValidLocalDate，`backup.ts:52-53`）；
  - 不限制 note / category name / icon 长度（`backup.ts:54,64-68`）；
  - 不限制数组规模与文件大小（`SettingsView.vue:34` 直接 file.text()，无大小检查）；
  - 不校验 exportedAt 是否是合法时间、ID 格式是否合理、settings.value 结构；
  - 无校验和/签名，不能区分「自己导出的文件」和「任意构造的同格式文件」。
- **根因**：手写校验器覆盖了主要字段，但缺少资源上限与内容约束。
- **影响面**：超大 JSON 阻塞主线程/内存；异常长文本破坏布局；未来日期进入业务规则（目前 UI 阻止未来日期，导入可绕过）。
- **复现**：构造一个 note 为 10 万字符或 transactions 10 万条的合法备份 → 恢复 → 主线程卡顿/列表布局异常（**未实际执行**，按代码推导）。
- **修复建议**：加文件大小（如 ≤10MB）与数组条数上限、note/name 长度上限、未来日期策略、exportedAt 解析校验；导入前显示摘要并流式/分块校验；可选校验和。

#### D12（P2）停用/缺失分类的编辑态不可见仍可保存

- **现象**：账本中某账单的分类在备份导入后为 isActive:false（或分类已不存在但历史数据仍在，理论上被备份校验阻止，当前主要来自人工导入的停用分类）。打开该账单编辑时，available 只显示 active 分类（`RecordView.vue:25`），当前 categoryId 不在网格中；canSave 只判断 categoryId 非空（`RecordView.vue:38`），所以用户可以在看不到所选分类的情况下保存。
- **根因**：编辑态没有把当前分类加入可选项/提示；available 的过滤条件与编辑态回填逻辑不匹配（`RecordView.vue:25,54-62`）；备份允许 isActive:false（`backup.ts:61-74`）。
- **影响面**：编辑后可能保留一个用户以为已不存在的分类；分类管理上线后会更常见。
- **复现**：构造合法备份，把一个分类 isActive 设为 false 且账单引用它 → 恢复 → 点开该账单 → 分类区无选中项但「保存修改」可用。
- **修复建议**：编辑态把当前分类临时加入网格并标注「已停用」，或强制用户重新选择；保存前校验分类属于当前类型且 active（或显式允许并提示）。

#### D13（P2）CSV 导出：浮点金额、不可回导、公式注入

- **现象**：(r.amount / 100).toFixed(2)（`src/services/backup.ts:169`）用浮点展示；即使当前安全整数范围内通常正确，也与项目「金额全程整数分」的约束不一致。CSV 只有「日期/类型/金额/分类/备注」五列，没有 id/createdAt/updatedAt/分类 id，**不能作为导入源**。备注等字段用引号包裹，但以 =、+、-、@ 开头时，Excel/Numbers 仍可能按公式解释（电子表格 CSV 注入）。
- **根因**：导出层用浮点格式化；字段设计只面向人读；没有公式前缀转义。
- **影响面**：低（当前金额范围/使用场景）；若用户把 CSV 分享给他人再打开，存在公式执行风险；未来做 CSV 导入时需要改格式并处理兼容。
- **复现**：备注填 =1+1 → 导出 CSV → 用 Excel 打开 → 观察单元格是否变公式。
- **修复建议**：用整数分做字符串格式化（元 + 两位补零）；补充 id/类型码列；对公式起始字符加单引号或空格转义；在 UI 说明 CSV 仅用于查看。

#### D14（P2）备份文件名 UTC 日期、版本号硬编码、成功提示无校验

- **现象**：备份文件名用 new Date().toISOString().slice(0,10)（UTC），在 Asia/Shanghai 凌晨 0-8 点导出会得到前一天的日期（`SettingsView.vue:21`）；设置页「关于」硬编码 v0.1.0（`SettingsView.vue:90`），与 `package.json:4` 无自动关联；「备份文件已生成」在下载未验证时也提示成功（`SettingsView.vue:22`）。
- **根因**：文件名用 UTC 而不是项目统一的本地日期（localDate()）；版本号手写；下载无回执。
- **影响面**：文件名日期误导、版本显示漂移、用户误以为备份成功；均不直接影响数据。
- **复现**：本地时间 2026-12-13 01:00 导出 → 文件名可能是 caelum-ledger-2026-12-12.json。
- **修复建议**：用 localDate() 命名；版本来自构建注入；下载/分享流程给出可验证反馈（结合 D3）。

---

## D. 数据安全与隐私专项

### D-1. IndexedDB 事务原子性

- **单条写入/删除**：ledgerRepository.save 使用 put（`src/repositories/ledger.ts:14`），remove 使用 delete（`ledger.ts:16`），均为单请求原子操作，不存在跨表一致性问题。
- **恢复**：db.transaction('rw', db.transactions, db.categories, db.settings, ...) 内先 clear 再 bulkAdd（`src/services/backup.ts:146-153`），失败会整体回滚；`tests/unit/backup.test.ts:199-215` 通过 mock bulkAdd 失败验证了「旧数据保留」。
- **导出**：三表读取不是同一事务（D6），见下。
- **结论**：写路径原子性合格；读路径（备份）需要修。

### D-2. 迁移策略

- 数据库只有 version(1)，schema 固定（`src/repositories/db.ts:11-16`）；没有 upgrade()、没有 db.on('versionchange')、没有 blocked 处理。
- 备份硬编码 SCHEMA_VERSION = 1，并拒绝其他版本（`src/services/backup.ts:6,89`）。
- 当前 v0.1.0 数据不受影响；但一旦有 schema/备份格式变更，缺少「保留旧用户数据」的既定路径。AGENTS.md 要求「upgrades 时保留数据、永不清空 store」，代码层尚未提供可复用的迁移骨架与测试。
- 结论：**P1 设计缺口**（D4），修复前不适合承诺长期数据兼容。

### D-3. navigator.storage.persist() / estimate()

- 全仓库未调用（grep 命中 0，见 M5）。
- 后果：无法向浏览器申请「持久存储」；无法展示当前用量/剩余配额；容量不足时只能等写入失败（QuotaExceededError）。
- Safari 的持久化 API 支持程度与 7 天清理策略**未在真机验证**；但「没有申请」是代码事实。
- 建议：首次成功记账后（用户手势内）调用 persist()；设置页展示 estimate() 结果与「上次备份时间」；容量不足时给出中文提示与备份引导。

### D-4. Origin 隔离风险

- DB 名固定 caelum-ledger（`src/repositories/db.ts:10`），数据文件属于 https://mycherish.github.io 这个 origin。
- GitHub Pages 无法给项目站点设置独立 origin：mycherish.github.io 下所有项目站点共享 origin 与存储配额。README 只说了开发地址与正式地址之间不迁移（`README.md:65`），未说明同 origin 的其他站点也能访问账本。
- 当前页面无 CSP（`index.html:1-16`），同源脚本注入没有第二道防线。
- 结论：**P1 隐私/完整性风险**（D5）；产品层面应重新评估「GitHub Pages 项目站点承载财务数据」的边界，或为账本使用独立域名/CSP/加密。

### D-5. 备份文件校验强度

| 校验项 | 是否覆盖 | 证据 |
|---|---|---|
| format === 'caelum-ledger-backup' | ✅ | `backup.ts:88` |
| schemaVersion === 1 | ✅（仅 1） | `backup.ts:89` |
| 三数组存在 | ✅ | `backup.ts:90-92` |
| 交易字段类型/存在 | ✅ | `backup.ts:44-59` |
| 金额安全整数 >0 | ✅ | `backup.ts:39-42` |
| 日期格式/真实日历日 | ✅ | `backup.ts:52-53`、`src/domain/date.ts:13-18` |
| 分类字段/类型/isActive | ✅ | `backup.ts:61-74` |
| 设置项 key/value/updatedAt | ✅（value 仅存在性） | `backup.ts:76-84` |
| 重复交易 ID / 分类 ID / 设置 key | ✅ | `backup.ts:99-117` |
| 交易引用分类存在 + 类型一致 | ✅ | `backup.ts:119-123` |
| 未来日期 | ❌ | `backup.ts:52-53` 仅格式校验 |
| note/name/icon 长度上限 | ❌ | `backup.ts:54,64-68` |
| 文件大小/数组规模上限 | ❌ | `SettingsView.vue:34` 无检查 |
| exportedAt 可解析 | ❌（仅非空字符串） | `backup.ts:94` |
| ID 格式（UUID 等） | ❌ | `backup.ts:47` 只要求非空 |
| 校验和/签名/加密 | ❌ | 无相关代码 |
| 导入前写库 | 先校验后写 | `backup.ts:144` |

**结论**：能有效防「误选/损坏/版本不符」；不能防「有人伪造同格式 JSON」；对超大/超长数据无防护。作为本地自用备份够用，但需要加上资源上限与更明确的导入摘要。

### D-6. 恢复是覆盖还是合并

- **覆盖**：restoreBackup 先 clear 三表再 bulkAdd（`backup.ts:147-152`）；UI 明确提示「恢复会覆盖当前账本，不会合并」（`SettingsView.vue:102`）。
- **保护**：显示备份/当前账单数、空备份需勾选（`SettingsView.vue:103-112`）；失败回滚。
- **缺口**：无「恢复前自动备份」、无「仅合并」选项、无按 ID 去重/冲突策略；用户误操作不可逆（D2）。

### D-7. 并发 / 多标签页风险

- 无 BroadcastChannel、无 storage 事件、无 Dexie liveQuery、无版本号/updatedAt 冲突检测（grep 0）。
- 典型风险：标签 A 恢复备份清空并导入旧数据；标签 B 仍展示恢复前的列表，用户点击编辑保存 → put 把已不存在的旧记录重新写回；两标签同时编辑同一账单 → 后写覆盖前写，无提示。
- Dexie 会在存储层串行化事务，避免索引损坏，但无法解决业务层「旧视图覆盖新数据」。
- 结论：M6 缺失；建议 Dexie liveQuery + BroadcastChannel 同步，或在恢复后写一个「数据纪元」版本号，旧标签页检测到后强制刷新。

### D-8. Safari 存储被清理风险

- 代码层面没有 persist()（M5）、没有自动备份（S5）、没有启动时完整性检查；README 明确提醒「Safari/iOS 的浏览器存储仍可能被用户清理或因设备存储压力删除，JSON 备份仍是最终恢复手段」（`README.md:74`）。
- 因此数据保全完全依赖：用户记得手动导出 + 导出真的成功（D3）。
- 平台具体清理策略（7 天无交互、安装到主屏幕是否豁免、存储配额）**未在真机验证**，本审计不能下平台结论；但「代码没有申请持久化、没有自动备份」是可验证的缺口。
- 建议：persist + 备份提醒 + iOS 真机验收 + 可选的加密云备份（需重新评估「无后端」约束）。

### D-9. 隐私面

- **正向**：`grep 'fetch|XMLHttpRequest|axios|WebSocket|sendBeacon|http://|https://' src` 命中 0，代码无主动网络请求、无分析 SDK、无账号、无广告；字体使用系统字体（`src/styles/base.css:1`）；`grep 'v-html|innerHTML|eval|new Function|document.write' src` 命中 0，无 XSS sink。
- **风险**：JSON/CSV 导出为明文，落盘到用户下载目录/文件 App；文件名可预测；同源 Pages 风险（D5）；无应用锁/生物识别；无加密备份选项。对「私密账本」定位，建议至少提供「导出前提示明文风险」与可选的加密备份。

---

## E. PWA 专项

### E-1. manifest 字段完整性

线上 https://mycherish.github.io/caelum-ledger/manifest.webmanifest（GET 200，430 字节）与源配置 `vite.config.ts:13-21` 一致：

| 字段 | 状态 | 值/说明 |
|---|---|---|
| name | ✅ | Caelum Ledger · 云岫账本 |
| short_name | ✅ | 云岫账本 |
| description | ✅ | 简单、私密、离线优先的个人记账工具 |
| start_url | ✅ | /caelum-ledger/ |
| scope | ✅ | /caelum-ledger/（与 SW scope 一致） |
| display | ✅ | standalone |
| orientation | ✅ | portrait |
| lang | ✅ | zh-CN |
| theme_color | ⚠️ | #f6f6f3 仅浅色；暗色模式未切换 |
| background_color | ✅ | #f6f6f3 |
| icons | ⚠️ | 192/512 PNG，但**没有 purpose（any/maskable）** |
| id | ❌ | 缺失；默认以 start_url 作应用标识，未来改 start_url 会产生「两个应用」 |
| screenshots | ❌ | 缺失；Chrome 安装 UI 无法展示应用截图 |
| shortcuts | ❌ | 缺失；无「记一笔」长按快捷入口 |
| categories/dir/display_override | ❌ | 非安装必要条件，但属于完整性缺口 |

**iOS 需要的 meta**（`index.html`）：

| 项 | 状态 | 证据 |
|---|---|---|
| apple-touch-icon 180 | ✅ | `index.html:11`，实测 180×180 PNG |
| apple-mobile-web-app-capable | ✅（旧式写法，iOS 仍识别） | `index.html:12` |
| apple-mobile-web-app-status-bar-style | ✅ default | `index.html:13` |
| apple-mobile-web-app-title | ✅ 云岫账本 | `index.html:14` |
| viewport-fit=cover | ✅ | `index.html:5` |
| apple-touch-startup-image | ❌ | 无启动图 |
| theme-color 暗色 | ❌ | 只有浅色 #f6f6f3 |
| mobile-web-app-capable | ❌（非必须；Android 主要看 manifest） | 无 |

### E-2. 图标与 maskable

- 实测文件：`public/icons/icon-192.png` 192×192 PNG、`icon-512.png` 512×512 PNG、`apple-touch-icon-180.png` 180×180 PNG、`favicon-32.png` 32×32 PNG（`file` 命令验证为 PNG 数据，非扩展名伪装）。
- `icon-512.png` 为满底色绿色方块 + 居中书本/星形图形，视觉内容大致落在中心安全区内；但 manifest **未声明 maskable**，Android 不会按自适应图标处理，可能被加白边/缩放进圆形遮罩（观感损失，非功能故障）。
- 缺失：1024 图标（非必需）、maskable 变体、purpose 声明。

**建议**：新增 icons 项 purpose: "maskable"（可用同一 512 图先验证），并保留 any；补 screenshots（手机/桌面两种尺寸）以启用更丰富的安装 UI。

### E-3. Service Worker 策略

- 生成方式：vite-plugin-pwa 默认 generateSW（`vite.config.ts:9-22`）。
- 注册：registerType: 'prompt'、injectRegister: null，由 `src/App.vue:16-28` 的 useRegisterSW 手动注册；构建产物中注册 URL 为 /caelum-ledger/sw.js、scope /caelum-ledger/（`dist/assets/index-C6GQh9vc.js`，线上同哈希）。
- 预缓存清单（线上 sw.js 实测）：index.html、404.html、manifest.webmanifest、两个 icons + favicon + apple-touch-icon + logo-c.svg、构建后的 JS/CSS、workbox-window。即「应用壳 + 图标 + manifest」全量预缓存。
- 导航策略：new NavigationRoute(createHandlerBoundToURL("index.html"))，所有导航请求回退到预缓存的 index.html；深链（/record 等）在离线时由 SW 直接接管，不依赖 GitHub Pages 404。
- 更新：cleanupOutdatedCaches()；SKIP_WAITING 消息处理（`dist/sw.js`）；无 clientsClaim/skipWaiting 的自动接管（符合 prompt 模式）；无 runtimeCaching（当前无网络请求，合理）。
- 缓存头：线上 sw.js cache-control: max-age=600；浏览器 SW 更新默认 updateViaCache='imports'，主脚本不受 HTTP 缓存影响（标准行为）；**未在浏览器验证**实际更新延迟。
- 404 路由恢复：`public/404.html:17-34` 把非静态扩展名的路径编码为 /caelum-ledger/?/<path>，`src/main.ts:12-13` 在创建 Router 前用 decodeGitHubPagesRedirect 还原（`src/router/github-pages.ts:11-25`）；`tests/unit/github-pages.test.ts` 5 例覆盖。
- 线上实测：/caelum-ledger/record 返回 HTTP 404（GitHub Pages 无 SPA rewrite，符合预期），响应体是 404.html；浏览器执行脚本后会跳到 /?/record 再由应用还原。

### E-4. 离线可用范围

| 页面/操作 | 离线可用 | 依据/说明 |
|---|---|---|
| 首次加载应用 | ❌ | 必须联网（`README.md:73`） |
| 已访问过 + SW 安装完成后的应用壳（账本/统计/设置/记一笔） | ✅ | 预缓存 index.html + assets；四个路由同一 SPA |
| 查看/新增/编辑/删除账单 | ✅ | 全部走 IndexedDB，无网络 |
| 月度统计 | ✅ | 本地读取 |
| JSON 备份导出 | ✅ | 纯 Blob 下载（但下载本身见 D3） |
| JSON 恢复 | ✅ | 本地文件 + IndexedDB 事务 |
| CSV 导出 | ✅ | 本地读取 + Blob |
| CSV 导入 | ❌ | 功能不存在 |
| 搜索/筛选 | ❌ | 功能不存在 |
| 检查更新 | ❌（静默失败） | registration.update() 离线 reject，`App.vue:21` 已 catch 为空 |
| 安装到主屏幕 | ⚠️ 未验证 | 离线时 manifest/图标已缓存，但安装入口通常需要浏览器在线判定 |

### E-5. 更新提示流程的现实可用性

- **触发**：首次注册 + 页面 visibilitychange 变可见时检查（`App.vue:18-23`）；无定时检查、无设置页「检查更新」按钮。
- **展示**：needRefresh || updateError 时底部提示条（`App.vue:60-65`），有更新按钮「立即更新」/重试。
- **执行**：updateServiceWorker(true) → 通知 waiting SW SKIP_WAITING → 接管后刷新（`App.vue:30-48`）。
- **现实问题**：D8 的计时器/错误态问题；更新检查依赖用户把页面切回前台；没有「稍后」/关闭按钮，提示条会持续占据底部空间；SW 注册失败时提示无操作按钮；更新流程没有任何自动化或真机验收记录。**结论：基本可用，但不适合作为「正式工具」的更新体验**，至少需要一次真机全流程验收 + 错误态修复。

### E-6. 线上部署验证（只读）

- GET https://mycherish.github.io/caelum-ledger/ → HTTP 200，content-length: 1281，last-modified: Fri, 11 Dec 2026 10:00:23 GMT。
- GET .../manifest.webmanifest → 200，内容与源配置一致（430 字节）。
- GET .../sw.js → 200，content-type: application/javascript，包含上文预缓存与 NavigationRoute。
- GET .../record → 404（GitHub Pages 预期），响应体为 404.html，脚本会恢复路由。
- **哈希一致性**：本地 dist 与线上资源的 SHA-256 完全一致（assets/index-C6GQh9vc.js e5c3df1f…、CSS 5575082b…、sw.js 0b4eeaea…、manifest b0e223dc…），说明线上就是本地 dist 的部署结果。dist 被 .gitignore 忽略（`.gitignore:5`），CI 会对每次 push 重新 build（`.github/workflows/deploy.yml:31-37`）。
- **未验证**：真实浏览器安装、离线、更新、iOS 主屏幕行为。本审计未启动浏览器自动化，也没有真机记录。

---

## F. 测试与工程质量快照

### F-1. npm test 真实输出（2026-12-13）

    RUN  v4.1.12 /Users/xuweidong/www/caelum/caelum-ledger

    ✓ tests/unit/github-pages.test.ts (5 tests) 4ms
    ✓ tests/unit/date.test.ts (3 tests) 4ms
    ✓ tests/unit/record-save.test.ts (6 tests) 5ms
    ✓ tests/unit/money.test.ts (8 tests) 17ms
    ✓ tests/unit/id.test.ts (6 tests) 14ms
    ✓ tests/unit/ledger.test.ts (6 tests) 29ms
    ✓ tests/unit/backup.test.ts (18 tests) 42ms

    Test Files  7 passed (7)
         Tests  52 passed (52)
      Start at  09:31:46
      Duration  267ms (transform 340ms, setup 0ms, import 493ms, tests 115ms, environment 2ms)

- 结论：**全绿**，7 个测试文件、52 个用例，exit code 0；使用 fake-indexeddb（`tests/unit/ledger.test.ts:1`、`backup.test.ts:1`）。
- 未运行 npm run build（约束要求不写 dist/）；构建由 CI 执行（`.github/workflows/deploy.yml:36-37`）。

### F-2. 脚本与类型检查

| 项 | 状态 | 证据 |
|---|---|---|
| 单元测试 | ✅ npm test / test:watch | `package.json:10-11` |
| 构建 | ⚠️ 存在但本次未运行 | `package.json:8`：vue-tsc -b && vite build |
| 独立类型检查脚本 | ❌ 无；只能通过 build 执行 vue-tsc -b | `package.json:6-12` |
| TypeScript 严格模式 | ✅ strict/noUnusedLocals/noUnusedParameters | `tsconfig.app.json:1` |
| Lint | ❌ 无 eslint/prettier/biome/stylelint 配置，无 lint 脚本 | 目录内无相关配置文件；`package.json:6-12` |
| 覆盖率 | ❌ 无 coverage 脚本/配置 | `package.json`、无 vitest coverage 配置 |
| 组件测试环境 | ❌ 无 jsdom/happy-dom/@vue/test-utils | node_modules 中无相关包；`vite.config.ts` 无 test 配置 |
| E2E/手动验收清单 | ❌ 仓库无 e2e 目录/验收文档 | 项目文件清单中无相关文件 |

### F-3. 测试覆盖到的模块

| 模块 | 文件 | 覆盖判断 |
|---|---|---|
| 金额解析/校验/格式化/键盘 | `tests/unit/money.test.ts`（8） | 较完整 |
| 日期本地格式/合法性/未来判断 | `tests/unit/date.test.ts`（3） | 较完整 |
| UUID 生成/降级/失败 | `tests/unit/id.test.ts`（6） | 较完整 |
| 保存编排（成功/ID 失败/保存失败/跳转失败/编辑） | `tests/unit/record-save.test.ts`（6） | 较好（纯函数注入） |
| 仓储 CRUD/排序/金额日期校验/关库重开 | `tests/unit/ledger.test.ts`（6） | 核心路径覆盖，无并发/迁移 |
| 备份校验/恢复/回滚/round-trip/空备份 | `tests/unit/backup.test.ts`（18） | 审计中最扎实的部分 |
| GitHub Pages 404 重定向解码 | `tests/unit/github-pages.test.ts`（5） | 覆盖主要编码形态 |
| 内置分类播种 | `tests/unit/ledger.test.ts:27-30`（间接） | 仅数量断言 |

### F-4. 明显缺口

1. **零组件测试**：LedgerView/RecordView/SettingsView/StatisticsView/App.vue 全部没有测试；列表删除、编辑回填、恢复对话框、空态、更新提示条均未自动化。
2. **导出链无测试**：exportCsv、downloadFile、文件名/编码、iOS 下载行为均无测试。
3. **PWA 无测试**：manifest 字段、SW 预缓存清单、导航回退、更新状态机均未测试/验收。
4. **迁移/升级无测试**：没有 v2 schema 迁移样例与测试，备份 schemaVersion 迁移也没有。
5. **并发/多标签页/容量无测试**。
6. **空备份恢复后的应用状态无测试**（D1）。
7. **加载/导出失败路径无测试**（D10）。
8. 无 npm run build 的本地验证记录（本次受约束未运行；CI 会跑）。
9. 无 lint/format 门禁，代码风格依赖人工（如 StatisticsView.vue 单行压缩写法、base.css 全文件 1 行）。
10. 无浏览器 e2e / 无真机验收记录（iOS 尤其关键）。

### F-5. 工程质量正向项

- 目录分层清晰：domain（纯逻辑）、repositories（Dexie）、services（备份/文件）、views（UI），符合 AGENTS.md 约定。
- 业务规则（金额、日期、ID、保存编排）抽成纯函数，便于测试；record-save 用 effects 注入，测试性设计良好。
- 备份「先校验后写事务」、恢复失败回滚、重复 ID/引用完整性校验均比 MVP 常见实现更严谨。
- 依赖克制：运行时仅 dexie/vue/vue-router（`package.json:13-17`），无 UI 框架、无分析 SDK。
- CI 在部署前跑 npm ci → npm test → npm run build（`.github/workflows/deploy.yml:30-37`），测试失败不会发布。
- 线上部署与本地 dist 哈希一致，部署链路可复核。

---

## G. 差距结论

### G-1. 一句话回答

**不能。** 现在的 Caelum Ledger 是一个「自己可以先试用、但不敢把全部账目只存在这里」的离线记账原型：核心记账链路和本地数据层已经可用，但数据保全（备份可靠性、恢复安全网、存储持久化、iOS 独立模式验证）与关键检索/管理能力（搜索筛选、分类管理、年度统计、迁移策略）还没有达到正式个人记账工具的最低门槛。

### G-2. 按优先级排序的前 8 项待办（PM 视角，不含实现细节）

1. **把「备份」做成可信的安全网**：iOS/主屏幕真机验证导出是否真的落盘；恢复前自动留一份当前账本；显示「上次备份时间」与备份年龄提醒。（对应 D2、D3、S5）
2. **iOS 真机兼容性整体验收**：添加到主屏幕、离线打开、下载/恢复文件、键盘遮挡、存储是否与 Safari 隔离/是否被清理；给出 iOS 安装与备份指引。（D3、S6、M7）
3. **存储持久化与容量预警**：申请持久存储、显示用量与配额、容量不足中文提示，降低 Safari/系统清理导致的全量丢失风险。（M5）
4. **搜索与筛选**：关键字搜索 + 类型/分类/金额/日期范围筛选，让历史账目可查。（M1、M2）
5. **分类管理**：让内置的 13 个分类变成可增删改/排序/停用的用户数据，同时保证历史账单引用不丢。（S1）
6. **数据迁移与升级策略**：数据库 schema 与备份格式的版本迁移方案 + 升级前自动备份，保证未来版本不会打不开老账本。（D4）
7. **多标签页一致性与删除安全网**：跨标签页同步/冲突提示，删除改为可撤销（回收站），避免「旧页面覆盖新数据」与误删不可恢复。（M6、M4）
8. **统计与 PWA 体验补齐**：年度/全周期/收入分类/趋势统计；修复更新提示与未知路由空白；补 manifest 安装增强字段（maskable/screenshots/shortcuts）。（S2、D8、D9、S6）

> 若只能做三件事：**1（备份可信）+ 2（iOS 真机验收）+ 3（持久化）**；这三件不做，其余功能做得再好也不敢当正式账本用。

---

## 附录 A. 本次使用的只读证据命令

    # 代码与结构
    find . -path ./node_modules -prune -o -path ./.git -prune -o -type f -print
    git log --oneline -8
    git status --short
    wc -l src/**/*.ts src/**/*.vue src/*.ts src/*.vue tests/unit/*.ts

    # 测试（唯一运行的会写临时缓存的命令；未写源码）
    npm test

    # 关键缺失项检索
    grep -rIn 'search|filter|keyword|query|筛选|搜索' src
    grep -rIn 'persist(|estimate(|navigator.storage|BroadcastChannel|storage|beforeunload' src
    grep -rIn 'csv|CSV' src
    grep -rIn 'v-html|innerHTML|eval|new Function|document.write' src
    grep -rIn 'fetch(|XMLHttpRequest|axios|WebSocket|sendBeacon|http://|https://' src

    # 线上只读核验（2026-12-13）
    curl -sSI https://mycherish.github.io/caelum-ledger/
    curl -sSI https://mycherish.github.io/caelum-ledger/manifest.webmanifest
    curl -sSI https://mycherish.github.io/caelum-ledger/sw.js
    curl -s -o /dev/null -w '%{http_code}' https://mycherish.github.io/caelum-ledger/record
    shasum -a 256 dist/assets/index-C6GQh9vc.js dist/assets/index-ZrxfQITv.css dist/sw.js dist/manifest.webmanifest
    # 与线上资源哈希逐一比对，结果完全一致（见 E-6）

## 附录 B. 明确「未验证」的事项

以下结论未在本审计中通过真机/浏览器自动化验证，只能作为风险提示，不能当作已确认事实：

1. iOS Safari 与主屏幕 Web App 中 Blob/<a download> 是否真正把 JSON/CSV 保存到「文件」App（D3）。
2. iOS 主屏幕 Web App 的 IndexedDB 是否与 Safari 共享同一存储容器、是否受 Safari 7 天无交互清理策略影响（D5/D-8）。
3. Service Worker 首次安装完成所需时间、离线首次打开、更新提示在真实设备上的时序（E-5）。
4. Chrome/Edge/Safari 对当前 manifest 的安装 UI 与 maskable 表现（E-2）。
5. Safari 对 navigator.storage.persist()/estimate() 的支持与返回值（D-3）。
6. 键盘弹起时记录页底部数字键盘/保存按钮是否被遮挡（B9）。
7. 多标签页恢复竞态（D7）、并发导出不一致（D6）未实际复现，结论来自代码结构。
8. 线上 dist 与 HEAD 源码的一致性：本地 dist 与线上哈希一致，但本次按约束未运行 npm run build，无法证明 dist 就是 HEAD 源码的重新构建产物（CI 每次重新构建，风险低）。

## 附录 C. 审计边界声明

- 未修改 src/、tests/、public/、package.json、vite.config.ts、index.html 或任何项目代码。
- 未执行 npm install、未新增依赖、未执行 git add/commit/push、未修改 IndexedDB schema。
- 未运行 npm run build（避免写 dist/）；npm test 已运行且全绿。
- 唯一写入的文件是本审计文档 design/phase-1.3/01-audit.md。

