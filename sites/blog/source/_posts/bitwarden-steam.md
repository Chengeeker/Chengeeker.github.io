---
title: 无需Root将Steam令牌(2FA)迁移到第三方密码管理器
description: 教程来源：https://www.nodeseek.com/post-234528-1
categories:
  - Tutorials
tags: [bitwarden]
date: 2026-02-07
updated: 2026-02-25
cover: https://img.infinitycm.top/file/20260207220006870.webp
---

## 准备工作
1. SteamTools（[下载地址：https://github.com/BeyondDimension/SteamTools/releases](https://github.com/BeyondDimension/SteamTools/releases)）
2. 手机SteamApp(已经登录Steam账号`**且已移除验证器**`)
3. 支持2FA的第三方密码管理器，如bitwarden（推荐使用[keyguard客户端](https://github.com/AChep/keyguard-app)）

## 教程开始

### 获取SteamGuard数据

#### SteamTools

![](https://img.infinitycm.top/file/20260207220355907.webp)

![](https://img.infinitycm.top/file/20260207220409500.webp)

![](https://img.infinitycm.top/file/20260207220433822.webp)

![](https://img.infinitycm.top/file/20260207220452262.webp)

![](https://img.infinitycm.top/file/20260207220506308.webp)

![](https://img.infinitycm.top/file/20260207220518355.webp)

### Base64转换Base32

`上一个步骤复制出来的shared_secret是Base64编码,需要将其转换成Base32,访问这个转换网站即可获得TOTP码`

[网址：https://the-x.cn/encodings/Base64.aspx](https://the-x.cn/encodings/Base64.aspx)

![](https://img.infinitycm.top/file/20260207220746725.webp)

### 导入到第三方密码管理器中

1. 在第三方密码管理器对应的`验证器密钥(TOTP)`中输入`steam://`并复制生成的`Base32 TOTP码`保存即可看到5位数的Steam令牌
2. 核对第三方密码管理器显示的令牌是否与steam显示的令牌一致

![](https://img.infinitycm.top/file/20260207220843594.webp)