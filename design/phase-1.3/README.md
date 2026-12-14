# Phase 1.3 · PWA 审计与 iOS 风格重设计（方向 B 定稿）

> **状态**：设计交付完成，**待人工确认后进入实现**。
> **本轮边界**：未改 `src/`、未改数据库、未加依赖、未 commit / push / deploy。
> 全部产物在 `design/phase-1.3/`，项目代码零改动（`git diff` 为空）。

## 目录

| 文件 | 内容 | 阶段 |
|------|------|------|
| [00-brief.md](00-brief.md) | 产品设计 brief：目标、可验收的设计原则、IA、设备矩阵、无障碍 | ①② |
| [01-audit.md](01-audit.md) | 功能审计：45 项（已实现 17 / 缺失 8 / 缺陷 14 / 建议 6），4 条 P1，全部带 `file:line` | ① |
| [02-ios-compat.md](02-ios-compat.md) | iOS 18/26/27 + Safari 能力矩阵（49 行）、降级策略（13 行）、真机验收（25 项） | ① |
| [03-directions.md](03-directions.md) | 三种视觉方向的定义、对比打分与推荐（B 已选定） | ① |
| **[tokens.css](tokens.css)** | **Design Tokens v1.1 唯一事实来源**（浅/深两套 + 语义层 + 材质 + 降级链） | ② |
| [04-tokens.md](04-tokens.md) | Tokens 说明：实测对比度、使用禁令、Do/Don't、验收方法 | ② |
| [05-components.md](05-components.md) | **12 个组件规范** × 10 小节 + 模糊核算 + 触控核查 + 92 条验收项 | ② |
| [06-pages.md](06-pages.md) | **四页规范**：结构图、数据来源、18 类状态矩阵、三档差异 + 58 条验收项 | ② |
| [07-security-plan.md](07-security-plan.md) | **4 条 P1 修复方案** + 同源 IndexedDB 专项 + 65 条验收 + 5 个决策点 | ② |
| [08-handoff-plan.md](08-handoff-plan.md) | **文件级开发计划**：Phase 1.4.0–1.4.7、AC-01–AC-30、M1/M2/M3、22 条风险 | ② |
| [09-acceptance-report.md](09-acceptance-report.md) | **设计验收报告**：交付清单、逐条验收、待确认清单、已知差异 | ② |
| **[spec.html](spec.html)** | **定稿可视化原型**：7 分区 / 31 屏（四页 × 浅深 × 390/430/375 + 状态矩阵） | ② |
| [directions.html](directions.html) | 历史：三方向并排对比原型（选择 A/B/C 时用） | ① |
| `screens/` | 截图：`spec-*.png`（定稿）、`dir-*.png` / `compare-*.png`（方向对比） | ①② |

## 一页结论

**审计**：核心增删改、金额日期校验、月度列表、统计、JSON 备份恢复、CSV 导出、PWA 离线壳与深链恢复都已闭环，52 个单测全绿；但 4 条 P1 让"把全部账目只存这里"不放心 —— 恢复无安全网、iOS 下载无兜底、无迁移策略、**博客与账本同源**。
**兼容**：真正的分水岭是 iOS 18 → iOS 26（不是 26 → 27）；iOS 27 的 Liquid Glass 是"收敛"（提易读性 + 超透明/全色调滑杆），Web 端取保守档；`backdrop-filter` 只能复刻模糊+调色；`navigator.vibrate`、Background Sync、`prefers-reduced-transparency` 在 iOS 不可用。另纠正：**iPhone 12 是 390×844pt**（375×812 是 12 mini / X 一代）。
**设计**：方向 B 定稿 —— 深绿主卡 + 悬浮胶囊导航 + 记账底部 Sheet；**全站仅 3 处模糊，面积 9.5%**；正文 17px、触控 44pt、金额等宽数字；浅深两套 tokens；四页 + 16 个状态屏。

## 怎么看原型

双击 **spec.html**（离线、无依赖、无外部资源）。

- 默认展示：材质预算与 Tokens 速览 → 四页浅色 390 → 四页深色 390 → 状态矩阵 A/B → 430 大屏 → 375 紧凑档。
- URL 参数：`?s=02` 只看某个分区、`?chrome=0` 去掉顶栏（截图用）。

历史对比稿 **directions.html**：三方向并排，用于回看当时的选择（`?layout=row&screens=ledger`）。

## 关键数值

| 项 | 值 |
|---|---|
| 模糊面积（390×844） | **9.5%**（保守口径 10.16%，上限 25%） |
| 允许模糊的元素 | 仅 3 处：品牌胶囊、月份胶囊、底部悬浮 TabBar |
| 正文 / 最小信息文字 | 17px / 13px（11px 仅全大写角标） |
| 触控下限 | 44×44pt（19 类可点元素全部达标） |
| 对比度（浅色） | 主文字 15.39:1 / 辅助 6.06:1 / 最小信息 4.50:1 / 品牌绿 5.40:1 |
| 对比度（深色） | 主文字 15.42:1 / 辅助 7.75:1 / 品牌绿 9.22:1 |
| 三档画布 | 390×844 主设计 / 430×932 / 375×812 紧凑 |
| 记账保存按钮 | 仅在底部，52 高，y 750–802（390） |

## 事实基线

- 仓库：`mycherish/caelum-ledger`，`main`，HEAD `a5e3cac`
- 线上：https://mycherish.github.io/caelum-ledger/ （HTTP 200）
- 单测：7 文件 / 52 用例全绿；技术栈 Vue 3.5 + TS 5.7 + Vite 6 + Dexie 4 + vite-plugin-pwa 0.21
- 本轮：**未改** `src/`、`public/`、`vite.config.ts`、`index.html`、`package.json`、`tests/`；**未改** schema；**未** commit / push / deploy

## 交付边界

已完成：Tokens、12 组件规范、四页规范、浅深视觉、16 个状态屏、三档宽度、文件级开发计划与验收标准、数据安全 P1 方案。

不在本轮：任何 `src/` 实现、schema 变更、依赖变更、分类管理/搜索/CSV 导入/回收站、趋势图、账号/云同步、提交与部署。

## 下一步

1. 你确认 [09-acceptance-report.md](09-acceptance-report.md) §7 的 10 项（尤其方向细节与 DEC-1～5）。
2. 确认后按 [08-handoff-plan.md](08-handoff-plan.md) 的 Phase 1.4.0 → 1.4.3 做 **M1**：Tokens + 壳 + 悬浮导航 + 账本页，先上 iPhone 12 真机看效果。

## 原型说明

- 原型中的账单是**虚构示例数据**，仅用于展示信息密度与排版。
- 原型只呈现**当前已实现的能力**（另加本轮明确要补的「降低透明度」开关与「更新提示」样式）；审计中标记为缺失/增强的能力（分类管理、搜索、CSV 导入、趋势图）**没有**出现在原型里。
- 原型是静态 HTML/CSS，不是 Vue 组件，不代表已实现。
