# Caelum Ledger · 云岫账本

极简、离线优先的个人记账 PWA。当前为 v0.1.0。

## 正式地址

部署为 GitHub Pages 项目站点：

https://mycherish.github.io/caelum-ledger/

项目站点位于子路径 `/caelum-ledger/`，Vite、Vue Router、PWA manifest 和 Service Worker 都按这个路径配置。

## 环境要求

- Node.js 20.19+ 或 22.12+
- npm

## 本地运行

```bash
npm install
npm run dev
```

打开：

```text
http://localhost:5173/caelum-ledger/
```

开发服务器会监听 `0.0.0.0`，可在同一局域网手机浏览器访问 Mac 的局域网 IP 加端口。注意：HTTP 局域网地址不是安全上下文，Service Worker、PWA 安装和离线能力不能在该地址下完成最终验收。

## 测试与构建

```bash
npm test
npm run build
npm run preview
```

本地 preview 地址：

```text
http://localhost:4173/caelum-ledger/
```

## 部署

部署到独立仓库 `mycherish/caelum-ledger`，不修改 `mycherish.github.io` 博客仓库。

- GitHub Pages Source：`GitHub Actions`
- 工作流：`.github/workflows/deploy.yml`
- 触发：`main` 分支 push 或手动 `workflow_dispatch`
- 流程：`npm ci` → `npm test` → `npm run build` → 上传 Pages artifact → 部署
- 站点使用 Vite `base: '/caelum-ledger/'`；Service Worker scope 限制为 `/caelum-ledger/`

GitHub Pages 没有服务器端 SPA rewrite，直接访问 `/caelum-ledger/record` 等深层路径时由 `public/404.html` 恢复路由，再交给 Vue Router 处理。首次访问仍需要联网加载应用壳。

## 数据与隐私

- 账单数据保存在当前浏览器 origin 的 IndexedDB 中。
- 没有账号、后端、广告、分析 SDK 或主动网络数据上传。
- 清除网站数据、卸载/清理浏览器数据可能导致本地数据丢失；请定期导出 JSON 备份。
- JSON 恢复会替换当前账本数据，请先备份现有数据。
- **IndexedDB 按 origin 隔离**：从局域网开发地址迁移到 GitHub Pages 时，不会自动迁移数据。请先在旧地址导出 JSON，再在新地址导入。
- 不要把 JSON 备份、IndexedDB 数据或用户账单提交到 GitHub。

## 当前已知限制

- CSV 目前只支持导出，暂不支持导入。
- 多设备同步、账号体系和云端同步尚未提供。
- AI 记账尚未评估和实现。
- 首次安装/首次加载需要网络；之后的应用壳可在离线时打开。
- Safari/iOS 的浏览器存储仍可能被用户清理或因设备存储压力删除，JSON 备份仍是最终恢复手段。
- PWA 更新由“新版本已准备就绪”提示和用户确认完成，不会静默强制刷新。
