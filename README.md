# 不可能虫鸣 · Unified Hexo Monorepo

这是 **「不可能虫鸣」**（主博客）与 **「虫鸣游戏小栈」**（游戏站）的双站点统一仓库（**Monorepo**）。两个站点均基于 **Hexo 8 + Butterfly** 构建，通过根目录的构建脚本合并输出到同一个 `dist/` 目录，对外统一挂载在 `https://infinitycm.top` 下：

| 站点 | 仓库路径 | 访问地址 | `root` | 主题 |
| :--- | :--- | :--- | :--- | :--- |
| **不可能虫鸣（主博客）** | `sites/blog/` | `https://infinitycm.top/` | `/` | `butterfly` |
| **虫鸣游戏小栈（游戏站）** | `sites/game/` | `https://infinitycm.top/game/` | `/game/` | `butterfly` |

---

## 为什么目录结构和传统 Hexo 不同？

传统 Hexo 仓库根目录直接是 `source/`、`_config.yml`、`package.json`。  
本仓库将两个独立的 Hexo 站点收拢在一起统一构建与部署，所以根目录承担**编排、共享模块与 CI/CD** 职责，真正的 Hexo 站点位于 `sites/blog/` 和 `sites/game/` 下：

```text
.
├── .github/
│   └── workflows/
│       └── deploy.yml          # GitHub Actions 自动同步、构建并部署
├── scripts/
│   ├── build.mjs               # 同步 shared 资源，分别构建两站并合并到 dist/
│   ├── preview.mjs             # 本地预览 dist/（默认 http://127.0.0.1:4173）
│   └── sync-apps.mjs           # 构建前自动同步「应用中心」的 GitHub 元数据
├── shared/
│   ├── butterfly-glass/        # 两站共用的 LucentUI 液态玻璃样式与脚本
│   ├── cache-refresh/          # Service Worker 缓存刷新脚本 (workbox-refresh-once.js)
│   ├── vendor/                 # 本地化的静态依赖（Font Awesome、pjax、medium-zoom 等）
│   └── _headers                # Cloudflare Pages 静态缓存与响应头规则
├── sites/
│   ├── blog/                   # 独立 Hexo 站点：主博客 (/)
│   │   ├── _config.yml
│   │   ├── _config.butterfly.yml
│   │   ├── package.json
│   │   ├── scripts/apps-tag.js # 「应用中心」Hexo 标签插件
│   │   └── source/
│   │       ├── _data/apps.yml  # 应用中心基础配置
│   │       └── _posts/         # 博客文章
│   └── game/                   # 独立 Hexo 站点：游戏站 (/game/)
│       ├── _config.yml
│       ├── _config.butterfly.yml
│       ├── package.json
│       └── source/
│           └── _posts/         # 游戏文章与目录.md
├── dist/                       # 合并构建产物（gitignored）
└── package.json                # 根目录编排命令
```

---

## 主要特性与配置说明

1. **双站独立配置、统一构建**
   - 两个站点各自维护独立的 `_config.yml`、`_config.butterfly.yml`、`package.json` 和 `source/`，互不干扰。
   - `scripts/build.mjs` 在构建前自动把 `shared/butterfly-glass` 与 `shared/cache-refresh/workbox-refresh-once.js` 同步进两站的 `source/`，再将 `sites/blog/public` 复制到 `dist/`、`sites/game/public` 复制到 `dist/game/`。
   - 静态资源 `shared/vendor/`、`shared/_headers` 和 `.nojekyll` 会一并写入 `dist/`。

2. **同域静态资源 & 零闪屏背景**
   - 常用前端库（Font Awesome、pjax、medium-zoom、typed.js、infinitegrid、instant.page）已本地化到 `/vendor/`，减少对第三方 CDN 的额外 TLS 握手。
   - 图片源文件存放在 GitHub 仓库 `Chengeeker/blogimg`，通过纯静态 Cloudflare Pages 加速分发（`https://img.infinitycm.top/file/...`），配合 `_headers` 设置长效强缓存（无 Workers / Functions，不消耗免费 CPU 额度）。
   - 两站通过 `inject.head` 直接在 `html` 上铺设各自壁纸并将 Butterfly 默认 `#page-header` 的纯蓝底色（`#49b1f5`）覆盖为透明，避免跨站切换或首屏加载时闪白/闪蓝。

3. **应用中心自动同步（`scripts/sync-apps.mjs`）**
   - 维护 `sites/blog/source/_data/apps.yml` 时只需填写 `category`、`name`、`desc`、`repo` 等基本信息。
   - 每次构建前自动通过 GitHub API 同步：
     - `updated`：**优先取最新 Release 的 `published_at`**，无 Release 的仓库回退取 `pushed_at`（北京时间 `YYYY-MM-DD`）。
     - `stars`：仓库 `stargazers_count`。
     - `version`：最新 Release 的 `tag_name`（无 Release 时保留原值）。
   - 单个仓库请求失败或遇到限流时自动保留原有字段，不会中断构建。

4. **关联模块**
   - 自定义主题分支：[Chengeeker/hexo-theme-butterfly](https://github.com/Chengeeker/hexo-theme-butterfly)
   - 图床仓库：`Chengeeker/blogimg`（`https://img.infinitycm.top`，纯静态 Cloudflare Pages）

---

## 本地开发与构建

需要 **Node.js 22+**。

```bash
# 1. 分别安装两站依赖
cd sites/blog && npm ci && cd ../..
cd sites/game && npm ci && cd ../..

# 2. （可选）同步应用中心 GitHub 数据
npm run sync:apps

# 3. 构建统一站点（输出到 dist/）
npm run build        # 构建主博客 + 游戏站
npm run build:blog   # 仅构建主博客
npm run build:game   # 仅构建游戏站

# 4. 本地预览 dist/（默认 http://127.0.0.1:4173）
npm run preview

# 5. 清理构建产物与 Hexo 缓存
npm run clean
```

---

## 自动部署（CI/CD）

由 [.github/workflows/deploy.yml](.github/workflows/deploy.yml) 驱动，仓库 GitHub Pages 来源需设为 **GitHub Actions（`workflow`）**：

- **触发条件**：推送至 `main` 分支、手动触发（`workflow_dispatch`），以及每天 **01:00 UTC（北京时间 09:00）** 定时触发以保持应用中心数据新鲜。
- **构建流程**：安装两站依赖 → 恢复 `sites/game/.cache` → 运行 `npm run sync:apps`（使用内置 `GITHUB_TOKEN`）→ 运行 `npm run build` → 上传 `dist/`。
- **发布目标**：
  - **GitHub Pages**：通过 `actions/deploy-pages` 自动发布。
  - **Cloudflare Pages**（可选）：若仓库配置了 `CLOUDFLARE_API_TOKEN` 与 `CLOUDFLARE_ACCOUNT_ID` Secrets，同时部署到 Cloudflare Pages 项目 `infinitycmblog`。

---

## 写文章位置速查

- **主博客文章**：`sites/blog/source/_posts/*.md`
- **游戏站文章**：`sites/game/source/_posts/*.md`（总目录为 `sites/game/source/_posts/目录.md`）
- **应用中心列表**：`sites/blog/source/_data/apps.yml`

推送到 `main` 后等待 GitHub Actions 完成即可自动上线，无需手动部署。
