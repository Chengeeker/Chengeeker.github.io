---
title: 用 Cloudflare 搭建自己的节点管理面板-forkedg
description: forkedg v1.2.4 新版桌面端部署教程：Windows 管理节点和订阅，Cloudflare Pages 上传转发包，支持本机、局域网与域名 HTTPS 订阅。
date: 2026-11-15
updated: 2026-12-27
categories:
  - Tutorials
tags:
  - cloudfare
  - 机场
  - forkedg
cover: https://img.infinitycm.top/file/20260228133139199.webp
---

之前写过一篇 edgetunnel 的部署教程，后来我基于它整理出了 forkedg。**现在项目已经换成了新的部署架构**：管理面板移到了 Windows 本地客户端中运行，Cloudflare Pages 只负责轻量转发（也支持把生成好的订阅手动同步到云端，方便电脑关机后刷新）。这篇文章按最新 `v1.2.4` README 重新整理。

#### 项目地址：https://github.com/Chengeeker/forkedg
#### 上游项目：https://github.com/cmliu/edgetunnel

> 本文按当前项目 README（v1.2.4）整理，Cloudflare 界面可能调整，遇到菜单位置变化时以控制台和[项目文档](https://github.com/Chengeeker/forkedg)为准。

## 📥 下载 v1.2.4

| 直接下载 | 使用方法 |
| --- | --- |
| **[Windows x64 客户端 v1.2.4](https://github.com/Chengeeker/forkedg/releases/download/desktop-v1.2.4/forkedg-windows-x64.zip)** | 完整解压，进入 `forkedg` 文件夹，双击 `forkedg.exe` |
| **[Cloudflare Pages 配套包 v1.2.4](https://github.com/Chengeeker/forkedg/releases/download/desktop-v1.2.4/forkedg-forward-pages.zip)** | 保留 ZIP，直接上传至 Pages。压缩包根目录只有 `_worker.js` |

当前 Pages 配套包沿用 [1.2.1](https://github.com/Chengeeker/forkedg/releases/tag/desktop-v1.2.1) 的完整适配版（SHA-256 与该版一致），已经部署过该版本的站点只需更新 Windows 客户端。

首次使用 Pages 请下载以上两个包；更新站点时把 Pages ZIP 上传部署到原项目，保留原域名和 `UUID`（使用域名订阅时同时保留 `SUB_KEY` 和 `SUB_KV` 绑定）。

相关链接：[版本说明](https://github.com/Chengeeker/forkedg/releases/tag/desktop-v1.2.4) · [SHA-256 校验值](https://github.com/Chengeeker/forkedg/releases/download/desktop-v1.2.4/SHA256SUMS.txt)

## 🆕 新版和旧版 CMD / 网页版有什么区别

**核心区别是管理面板在哪里运行、配置在哪里保存：**

- **新版 Windows 客户端**：在电脑上管理站点、保存配置和生成订阅；配套 Pages 默认只负责转发连接。需要电脑关机后刷新订阅时，再手动同步一份订阅到云端。
- **旧版网页管理版 / CMD 部署工具**：把完整网页版部署到 Cloudflare，在云端 `/admin` 管理站点，配置保存在云端 KV。

两种方式下，手机都可以在电脑关机后继续使用已下载的有效配置。如果仍需保留云端 `/admin` 网页后台，请保留原部署，不要用桌面配套包覆盖它。

## 🌐 先选订阅方式

| 使用场景 | 在「节点与订阅」中选择 | 客户端刷新时读取什么 |
| --- | --- | --- |
| 在运行面板的电脑上使用 | 本机 | 当前电脑上的配置，地址以 `http://127.0.0.1:13337/` 开头 |
| 手机、平板和电脑在同一局域网 | 局域网 | 当前电脑上的配置，同网设备可以共用链接 |
| 手机在外面，或电脑经常关机 | 域名 HTTPS | 云端最后一次成功同步的订阅 |

本机和局域网链接需要电脑在线且面板已登录才能刷新；域名链接可独立刷新，但本地修改后需要手动同步一次。

## 💻 启动 Windows 客户端

- **桌面版**：自带运行环境、`CFData-WEB` 本地优选工具和订阅转换器。解压后保留 `resources` 和 DLL 文件，日常只需双击 `forkedg.exe`。
- **浏览器兼容版**：供已有本地配置的用户使用。先退出桌面版，再用原 Windows 账户运行 `forkedg-browser.exe`，通过默认浏览器管理同一份配置（两个入口不要同时运行，结束时点「桌面管理 → 停止兼容版」）。兼容入口需要 PowerShell 7 和带有效签名的 Node.js 24 及以上，详见[浏览器兼容说明](https://github.com/Chengeeker/forkedg/blob/main/docs/windows-desktop.md#windows-桌面窗口打不开时)。

## 🛠 新建 Pages 站点

1. 打开 Cloudflare 控制台的 **Workers 和 Pages**，创建一个[直接上传（Direct Upload）项目](https://developers.cloudflare.com/pages/get-started/direct-upload/)，上传 `forkedg-forward-pages.zip`。记下分配的生产域名（如 `example.pages.dev`），也可绑定自定义域名。
2. 打开 `forkedg.exe`，选择 **桌面管理 → 添加配置 → 新建配置**。填写配置名称、实际域名（只填主机名，如 `example.pages.dev`）和本地管理密码。保留「为新站点生成 UUID」，点击「创建并前往登录」。
3. 登录后回到「桌面管理」，点击 **复制 UUID**。在 Cloudflare Pages 项目的 **设置 → 变量和机密**（生产环境）新增名为 `UUID` 的机密，粘贴刚才复制的值。本地管理密码无需上传。
4. 保存后用同一个 ZIP 重新创建一次生产部署，让变量生效。

> 只用本机或局域网订阅时，云端配置到这里就完成了。如需使用域名 HTTPS 订阅（电脑关机也能刷新），可以把下面 `SUB_KEY` 和 `SUB_KV` 一起配好再重新部署。
>
> 注意：仓库根目录的 `_worker.js` 用于完整网页版，桌面版请使用配套的 `forkedg-forward-pages.zip`。

## 🔄 接入已有站点

如果已经在用旧版站点，打开 **桌面管理 → 添加配置**，按手头的资料选择入口：

| 已有资料 | 操作 |
| --- | --- |
| 正在使用的域名和 UUID | 选「新建配置」，取消「为新站点生成 UUID」，填入原域名和原 UUID（v4） |
| 旧网页版的 Cloudflare KV | 选「从 KV 导入」，填入账户 ID、旧命名空间 ID 和只读令牌，设置本地管理密码 |
| `config.json` 或 KV 导出文件 | 选「从文件导入」，核对域名、UUID 和优选地址 |
| 桌面版 `.fkg` 加密备份 | 选「恢复备份」，用备份口令恢复成新配置，再用原管理密码登录 |

从 KV 导入只需 `Workers KV Storage Read` 权限，程序只读取 `config.json` 和可选的 `ADD.txt`，不会改写旧 KV，也不保存令牌。

## 📱 保存节点并导入手机

1. 在 **优选订阅生成** 中检查节点。如果想用自己填写或测速选出的地址，先把「优选订阅模式」设为 **自定义订阅**，核对「自定义优选」列表后点击 **保存节点**。
2. 打开 **节点与订阅**，按场景选择「本机」「局域网」或「域名 HTTPS」。
3. 找到 **Clash / Mihomo 订阅**、**sing-box 订阅** 或 **Base64 订阅**，点击 **复制订阅**。
4. 在手机客户端选择「从 URL 添加 / 远程订阅」粘贴链接并更新，确认节点出现且可连接即可。

> 局域网订阅为 HTTP 明文传输，请仅在可信网络使用；链接中含电脑局域网 IP（不要换成手机 IP）和下载令牌，请妥善保管。

### 电脑关机后通过域名刷新（可选）

1. 在 **节点与订阅 → 域名 HTTPS** 确认订阅域名，展开 **首次配置 Cloudflare Pages**，点击 **复制 SUB_KEY**。
2. 在配套 Pages 项目的生产环境保留原 `UUID`，新增机密 `SUB_KEY` 并粘贴刚才的值。
3. 创建或选择一个 Workers KV 命名空间，在项目 **设置 → 绑定** 中添加 [KV 命名空间绑定](https://developers.cloudflare.com/pages/functions/bindings/)，变量名填 `SUB_KV`。保存后重新部署配套包。
4. 回到桌面版确认节点已保存，点击 **同步到云端**。首次成功后复制「域名 HTTPS」下对应格式的链接导入手机。

以后每次修改按 **保存节点 → 同步到云端 → 客户端刷新** 的顺序操作即可。

## 💾 备份与升级

- **备份**：在 **桌面管理 → 创建加密备份** 设置至少 8 位独立口令，保存 `.fkg` 文件（包含管理密码、密钥和日志），口令与文件分开保管。
- **升级**：先退出旧版，将新压缩包完整解压到新目录，用原 Windows 账户登录并验证订阅与连接，确认无误前保留旧目录以便回退。详细说明见[桌面版完整指南](https://github.com/Chengeeker/forkedg/blob/main/docs/windows-desktop.md)。

## ❓ 常见问题

| 现象 | 排查方向 |
| --- | --- |
| 局域网导入一直转圈 | 确认链接不是 `127.0.0.1`；点「刷新网卡」选择与手机 Wi-Fi 同网段的电脑网卡，IP 变化后重新复制链接 |
| 开 VPN 后无法刷新 | 在手机 VPN 客户端允许访问局域网，检查访客 Wi-Fi 与设备隔离；无法直连时改用域名链接 |
| 同网设备仍然超时 | 检查 Windows 防火墙入站规则，仅允许可信子网访问 `forkedg.exe` 对应网卡的 TCP `13337` |
| 浏览器访问云端 `/admin` 报 404 | 桌面配套包只提供转发和可选域名订阅，请从 Windows 客户端进入管理面板 |
| 域名同步报 401 / 404 / 405 | 401 核对域名、`UUID`、`SUB_KEY` 和电脑时间；404 / 405 核对目标域名和部署包是否支持同步 |
| 域名同步报 503 | 检查生产环境的 `UUID`、`SUB_KEY` 与 `SUB_KV` 绑定，确认修改后已重新部署 |
| 已经导入，但关机后无法连接 | 检查手机是否保留上次下载的节点，再核对转发域名、`UUID` 与云端部署状态 |

## 📚 其他部署方式

- **网页管理版**：保留原来的 [Pages + GitHub 部署与环境变量说明](https://github.com/Chengeeker/forkedg/blob/main/docs/web-deployment.md)。
- **Windows CMD 部署工具**：用于网页版部署，详见[CMD 部署说明](https://github.com/Chengeeker/forkedg/blob/main/docs/pages-redeploy.md)（更新桌面版无需运行）。
- **Workers / 分离部署**：普通 Worker 独立转发入口见[桌面版指南](https://github.com/Chengeeker/forkedg/blob/main/docs/windows-desktop.md#从空白站点开始)，分离部署见 [split-deployment.md](https://github.com/Chengeeker/forkedg/blob/main/docs/split-deployment.md)。

## 📌 来源与许可

forkedg 基于 [cmliu/edgetunnel](https://github.com/cmliu/edgetunnel) 修改。桌面应用、Worker 和网页源码采用 GPL-2.0，独立的 `local-cfdata` 启动器采用 GPL-3.0-or-later。功能说明、更新记录和许可证以[项目仓库](https://github.com/Chengeeker/forkedg)为准。
