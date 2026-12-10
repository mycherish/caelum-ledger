# Caelum Ledger · 云岫账本

极简、离线优先的个人记账 PWA。当前为 v0.1.0 初始 MVP 源码。

## 环境要求
- Node.js 20.19+ 或 22.12+
- npm

## 本地运行

```bash
npm install
npm run dev
```

开发服务器会监听 `0.0.0.0`，可在同一局域网手机浏览器访问 Mac 的局域网 IP 和 Vite 端口。注意：localhost 可用于本机开发；手机通过局域网 IP 访问时不是安全上下文，PWA 安装及 Service Worker 需要 HTTPS。可先用来验证页面与记账逻辑。

## 测试与构建

```bash
npm test
npm run build
npm run preview
```

## 部署与安装
PWA 的 Service Worker 和安装能力要求 HTTPS（localhost 除外）。可将仓库连接到 Cloudflare Pages，构建命令 `npm run build`，输出目录 `dist`。部署后使用 iPhone Safari 打开 HTTPS 地址，通过分享菜单的“添加到主屏幕”安装；Android Chrome 使用“安装应用”或“添加到主屏幕”。

## 数据与隐私
- 账单数据保存在当前浏览器配置文件的 IndexedDB 中。
- 没有账号、后端、广告、分析 SDK 或主动网络数据上传。
- 清除网站数据、卸载/清理浏览器数据可能导致本地数据丢失；请定期导出 JSON 备份。
- JSON 恢复会替换当前账本数据，请先备份现有数据。

## 当前已知限制
- 当前版本尚未实现账单编辑页面的完整删除入口、分类管理 UI、暗色模式手动切换、跨设备同步及自动备份。
- 浏览器更新提示目前为基础实现，需在真机上验证 iOS Safari 的更新行为。
- PWA 图标需要生成真实 PNG 资源后才能通过最终安装验收。
- 本地开发服务器不等于可安装的 HTTPS PWA。
