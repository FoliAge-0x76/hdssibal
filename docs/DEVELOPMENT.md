# 开发环境准备与协作指南

> **适用对象**：参与本项目的开发者
> **平台**：Windows 10 / 11（本文全部命令均为 PowerShell）
> **预计耗时**：从空白机器起约 30–60 分钟；工具已装齐则 10 分钟以内
>
> 本文档只讲「怎么把环境跑起来、怎么一起改代码」。
> 业务规则见 [`REQUIREMENTS.md`](./REQUIREMENTS.md)；GitHub OAuth 与部署流水线的人工配置见其第 10 章。

---

## 1. 项目速览

一句话：**音游谱面投稿与公众评分比赛的在线会场**，静态前端 + BaaS 后端，零自建服务器。

| 层次 | 选定技术 | 说明 |
|---|---|---|
| 前端 | Vue 3 + Vite + TypeScript | 单页应用（SPA） |
| 状态 | Pinia | 会话、用户、活动状态 |
| 路由 | Vue Router | 含登录守卫 |
| 样式 | 原生 CSS + CSS 变量 | 深色音游风，支持深浅色切换 |
| 后端 | 腾讯云 CloudBase（PG 模式，上海） | Auth + PostgreSQL + RLS + 云存储 + 云函数 |
| 数据 | PostgreSQL + 行级安全（RLS） | **权限最终由数据库判定** |
| 文档渲染 | markdown-it | 活动规则等富文本 |
| 托管 | GitHub Pages | 推送到 `main` 即自动构建部署（`https://hdssibal.top/`，免 ICP 备案，见 5.4） |
| 云函数 | `api-proxy` + `works-audit` | `api-proxy` 做 CORS 反向代理（体验版套餐的过渡方案）；`works-audit` 每周 Storage 对账与孤儿文件清理（`cloudfunctions/works-audit/`） |
| 定时任务 | `works-audit` 的 SCF 定时触发器 | 7 段 cron `0 0 3 * * 1 *`，每周一 03:00 |

**架构红线（改代码时必须守住）**

1. **前端只持有公开密钥**（`VITE_CLOUDBASE_PUBLISHABLE_KEY`）。CloudBase API Key（service_role 等价物）绝不进入前端产物。
2. **权限判定写在数据库 RLS 里**，前端隐藏按钮只是体验优化，不构成权限。
3. **投稿三件套由平台托管**（`track.mp3` + `maidata.txt` + `bg.png`/`bg.jpg`），存于 Storage；路径与权限见 REQUIREMENTS 8.8、17.13。
4. **三件套合计 ≤ 10 MB**，文件名固定；校验必须前端、后端、数据库三层都在，不能只靠前端。
5. **文件访问必须走 storage 适配层**，不要在组件里直接 import CloudBase 存储 SDK —— 后续要能无痛切到 Cloudflare R2（见 REQUIREMENTS 12.8）。

---

## 2. 开始之前：账号与权限

| 类别 | 项目 | 必需 | 从哪获取 | 用途 |
|---|---|:--:|---|---|
| 账号 | GitHub | ✅ | github.com | 登录站点 + 提交代码 |
| 账号 | 腾讯云 | ✅ | cloud.tencent.com（需实名认证） | 开通 CloudBase 环境、计费与备案 |
| 环境 | CloudBase | ✅ | tcb.cloud.tencent.com | 数据库 / 认证 / 存储 |
| 权限 | 仓库写权限 | ✅ | 找维护人邀请加入 | 推送分支 |
| 权限 | CloudBase 环境成员 | ⬜ 视分工 | 找维护人在腾讯云 CAM / 云开发控制台邀请 | 改表结构与 RLS |

> 静态托管用的是 **GitHub Pages**（仓库公开 + GitHub Free），不需要额外账号；域名 `hdssibal.top` 的 DNS 在阿里云，只有改解析时才需要阿里云账号。

> **不要自行新建 CloudBase 环境**。开发统一共用同一个开发环境；自建环境会导致表结构与 RLS 策略分叉，且没有种子数据。个人可以先用免费体验版练手，但不要接入仓库配置。

> 本节这些账号与权限都在浏览器里完成，与操作系统无关；**需要装到本机的东西见第 3 章**。
> 拿到仓库写权限之后，才能做第 3.5 节的 `git clone`。

---

## 3. 工具链（Windows）

**下面假设你的机器上什么都没装**，从零开始装齐即可。全程只用 Windows 自带的 PowerShell。

| 工具 | 版本要求 | 必需 | 用来做什么 |
|---|---|:--:|---|
| Git | 2.40 或更新 | ✅ | 拉代码、提交、推送 |
| Node.js | **24.x LTS** | ✅ | 跑 `dev` / `build` / `typecheck` |
| npm | 随 Node 自动装好 | ✅ | 安装项目依赖（**不要混用 pnpm / yarn**） |
| VS Code | 近版 | 推荐 | 编辑器，配合第 3.4 节的插件 |

**先自查，再决定装什么**：按 `Win + X` → 「终端」或「Windows PowerShell」，逐条执行：

```powershell
node -v        # 期望 v24.x
npm -v         # 有版本号即可
git --version  # 期望 2.40 以上
```

哪条报「无法将…项识别为 cmdlet、函数…」或版本不满足，就按对应小节装哪一个。

三条都通过 → 确认第 3.1 节的 Git 身份已配置，再从第 3.4 节继续（VS Code 已装好就直接到第 3.5 节）。

### 3.1 安装 Git

```powershell
winget install --id Git.Git -e
```

> `winget` 本身报「无法识别」？说明系统缺「应用安装程序」——去 Microsoft Store 搜「应用安装程序」装上，或直接从 [git-scm.com/download/win](https://git-scm.com/download/win) 下载安装包。

装完**关掉并重开 PowerShell**，再执行 `git --version` 确认。

首次使用 Git 需要登记身份（只做一次，`--global` 对全机生效）：

```powershell
git config --global user.name "你的名字"
git config --global user.email "你的邮箱"
git config --global core.autocrlf true    # Windows 建议开启，避免换行符差异把整份文件标成已修改
```

### 3.2 安装 Node 24 LTS

两条路，**选一条即可**。

**方式一：nvm-windows（推荐）** —— 以后能跟着 `.nvmrc` 自由切换 Node 版本

1. 到 [nvm-windows Releases](https://github.com/coreybutler/nvm-windows/releases) 下载 `nvm-setup.exe` 并安装（会弹 UAC，点「是」；中途询问 Node 的安装位置，保持默认即可）；
2. **以管理员身份**重开 PowerShell（开始菜单搜 PowerShell → 右键 → 以管理员身份运行）；
3. 执行：

```powershell
nvm install 24
nvm use 24
```

> `nvm use` 需要管理员权限，否则会报符号链接相关的错误。装完后**关掉并重开**普通 PowerShell 窗口再验证。

**方式二：官方安装包** —— 更省事，但没有版本切换能力

```powershell
winget install --id OpenJS.NodeJS.LTS --exact --accept-source-agreements --accept-package-agreements
```

> 或到 [nodejs.org/en/download](https://nodejs.org/en/download) 下载 Windows Installer（`.msi`），认准 **LTS** 那一栏。
> **要注意包 ID**：winget 里的 `OpenJS.NodeJS.LTS` 才是 LTS（目前 24.19.0），`OpenJS.NodeJS` 是 Current（目前 26.7.0）。本项目统一走 LTS。

两种方式装完都要**关掉并重开 PowerShell**，再验证 `node -v` 输出 `v24.x`、`npm -v` 有输出。

> **为什么是 24 LTS**：`.nvmrc` = `24`，`package.json` 的 `engines` = `>=24`。注意 Vite 自身只要求 20.19+ 或 22.12+，**24 LTS 是本团队统一的版本**，不是 Vite 的下限。要再升版本请同时改这两处。
> 用了方式一的话，此后在仓库目录里执行 `nvm use` 就会自动切到 `.nvmrc` 指定的版本。
> **改版本时别忘了线上**：两个 workflow（`ci.yml`、`deploy.yml`）都用 `node-version-file: .nvmrc` 取 Node 版本，改 `.nvmrc` 后线上会同步生效；若在别处（如本地）还留着旧版本，就会出现「本地能构建、CI 却失败」。

### 3.3 两个常见的坑（可选处理）

- **`npm install` 长时间没进度**：换成国内镜像源，再重试。
  ```powershell
  npm config set registry https://registry.npmmirror.com
  ```
- **PowerShell 报「无法加载文件 …\npm.ps1，因为在此系统上禁止运行脚本」**：放宽当前用户的脚本策略，之后重开终端。
  ```powershell
  Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
  ```

### 3.4 安装 VS Code 与插件

```powershell
winget install --id Microsoft.VisualStudioCode -e
```

> 或到 [code.visualstudio.com](https://code.visualstudio.com/) 下载安装包。安装时建议勾选「将『通过 Code 打开』操作添加到 Windows 资源管理器目录上下文菜单」，方便右键打开仓库。

装齐以下插件可避免大部分「在我机器上是好的」问题：

| 插件 | 作用 |
|---|---|
| Vue - Official（原 Volar） | `.vue` 单文件组件支持（Volar 2.x 已内置 TS 插件） |
| ESLint | 代码规范（配置补齐后生效） |
| Prettier | 统一格式 |
| EditorConfig for VS Code | 统一缩进与换行符 |
| DotENV | `.env*` 文件语法高亮，避免变量名看错 |

> 仓库已提交 `.vscode/extensions.json`：用 VS Code 打开仓库时会提示「安装推荐插件」，按提示点即可一次装齐。
> 该文件同时把 Vetur 与已废弃的 Volar 1.x TypeScript 插件列入了 `unwantedRecommendations`——**这两个不要装**，它们与 Volar 2.x 同时启用会导致 `.vue` 的类型解析错乱。

### 3.4.1 配置 CloudBase MCP（推荐，能省掉大量手点控制台）

参考[官方文档](https://docs.cloudbase.net/ai/cloudbase-ai-toolkit/ide-setup/github-copilot)把 CloudBase 接到 VS Code 的 Copilot Chat：

1. 仓库里已有 [`.vscode/mcp.json`](../.vscode/mcp.json)，内容是官方的**远程模式**（只写地址，不落任何密钥）：

   ```json
   {
     "servers": {
       "cloudbase": { "type": "http", "url": "https://tcb-api.cloud.tencent.com/mcp/v1" }
     }
   }
   ```

2. VS Code 里按 `Ctrl + Shift + P` → **MCP: List Servers** → 选 `cloudbase` → **Start**；
   首次启动会弹浏览器让你用腾讯云账号授权（相当于登录控制台，令牌不写进仓库）。
3. 授权后，在 Copilot Chat 里把模式切到 **Agent**，就能直接说：

   - 「列出我的 CloudBase 环境」
   - 「在 hdussibal-hub 环境里执行 `db/migrations/0001_init.sql`」
   - 「把 `db/seed/0002_test_event.sql` 跑一遍，然后查 events 表确认」

**能做什么 / 不能做什么**

| 场景 | 支持 |
|---|---|
| 建表、改表、执行 SQL（PG 模式） | ✅ 走云 API `ExecutePGSql`，等价于控制台 SQL 编辑器 |
| 云存储 bucket 与文件操作 | ✅ |
| 查用户、改登录方式 | ✅ |
| 让 AI 帮你写 CloudBase 业务代码 | ✅ 配合 [skill.md](https://docs.cloudbase.net/skill.md) 里的 Skills |

> **注意**：MCP 用的是**你本人的腾讯云账号权限**，等于控制台。它不改变线上安全边界——RLS 仍必须写对，因为浏览器端只带 Publishable Key。
> **不要**把 MCP 登录后的任何令牌复制进 `.env.local` 或代码。

### 3.5 环境初始化

确认已拿到仓库写权限（见第 2 章），然后在 PowerShell 里：

```powershell
git clone <仓库地址>
cd hdssibal
nvm use          # 可选：只有装了 nvm-windows 才执行，用于切到 .nvmrc 指定的 Node 版本
npm ci
```

首次 clone 私有仓库时，会弹出浏览器让你登录 GitHub 授权（凭据由 Git for Windows 自带的凭据管理器保存，只需一次）。

**预期结果**：无报错，生成 `node_modules/`。

> 锁文件已与 `package.json` 同步，日常统一用 `npm ci`——它严格按锁文件还原，不会顺手升级依赖。
> 确需增删依赖时才用 `npm install`，并在同一个 PR 里提交更新后的 `package-lock.json`。

---

## 4. 环境变量

变量清单的**唯一事实来源**是仓库根的 [`.env.example`](../.env.example)，本文档只解释每个变量的含义。

```powershell
Copy-Item .env.example .env.local
```

然后编辑 `.env.local`：

| 变量 | 从哪复制 | 必需 |
|---|---|:--:|
| `VITE_CLOUDBASE_ENV_ID` | 云开发控制台 → 环境 → 环境总览 | ✅ |
| `VITE_CLOUDBASE_REGION` | 固定 `ap-shanghai`（新加坡环境填 `ap-singapore`） | ✅ |
| `VITE_CLOUDBASE_PUBLISHABLE_KEY` | 云开发控制台 → 环境 → API Key 配置 | ✅ |
| `VITE_CLOUDBASE_COVERS_BUCKET` | 活动封面 bucket，默认 `covers` | 可选 |
| `VITE_CLOUDBASE_WORKS_BUCKET` | 投稿三件套 bucket，默认 `works` | 可选 |

### 4.1 三个必踩的坑

1. **漏了 `VITE_` 前缀** → 变量在代码里读到 `undefined`。Vite 只会注入带该前缀的变量。
2. **只认 `.env.local`** → `.env.example` 是模板、不会生效；真实值必须写进 `.env.local`（该文件已被 `.gitignore` 忽略）。
3. **改完变量没重启** → 环境变量是**构建时注入**的，改完必须重启 dev server 才生效。

### 4.2 密钥红线 🔴

| 密钥 | 能放哪 | 绝对不能放哪 |
|---|---|---|
| `VITE_CLOUDBASE_PUBLISHABLE_KEY` | 前端环境变量、仓库、客户端代码 | — |
| `CLOUDBASE_APIKEY`（service_role 等价） | **仅**云函数 / 云托管的环境变量 | 前端环境变量、`.env.local`、任何带 `VITE_` 前缀的变量 |
| `RESEND_API_KEY` | **仅**云函数的环境变量 | 同上 |

> `service_role` key 会**绕过所有 RLS 策略**。一旦它进入前端产物或被加上 `VITE_` 前缀，等同于把数据库的写权限完全公开。这类问题在代码评审时属于**必须打回**的级别。

### 4.3 云存储：PG 模式的 bucket 与 RLS

PG 模式**没有**传统意义的默认存储桶，云存储的元数据就在 `storage.buckets` / `storage.objects` 两张 PG 表里：

- 表级 GRANT 已由平台放开，**唯一起作用的是 RLS Policy**；平台默认一条 policy 都不建，所以不写策略时上传和读取全是 403。
- bucket 通过 `storage.buckets` 一行数据表示（`public = true` 只是标记，**真正放开读权限的是 policy**）。
- 客户端用 `app.storage.from(bucket).upload() / getPublicUrl() / createSignedUrl()`，走 `@cloudbase/js-sdk/storage`；返回的公网地址形如
  `https://<envId>.api.tcloudbasegateway.com/v1/storages/object/public/<bucket>/<path>`。
- **两个 bucket、两套权限**（建桶与策略都写在迁移里，客户端没有建桶权限）：

  | bucket | 迁移 | 读取 | 写入 |
  |---|---|---|---|
  | `covers` | [`0004_event_cover_storage.sql`](../db/migrations/0004_event_cover_storage.sql) | 匿名可读 | 登录用户（`event-covers/` 前缀） |
  | `works` | [`0006_works_storage.sql`](../db/migrations/0006_works_storage.sql) | 登录用户可读；匿名**只能**读 `%/thumb.webp` | 已报名、投稿期内的用户，文件名固定 |

- 三件套的写入策略以「当前用户已报名某届、且该届处于投稿期」为闸门（`registrations ⋈ events`），并限制路径为 `{uuid}/track.mp3`、`{uuid}/maidata.txt`、`{uuid}/bg.png`（或 `bg.jpg`）、`{uuid}/thumb.webp`。
- **私有桶不能用 `/object/public/...`**：`works` 是私有桶，公网直链对桶内任何对象都返回 404。缩略图靠 `createWorkThumbUrls()` 调 `createSignedUrls`（匿名也放行，因为 RLS 对 `%/thumb.webp` 有 SELECT 策略）拿带 token 的临时地址，TTL 7 天；三件套下载则是登录用户 `createSignedUrl` 1 小时有效的签名地址。
- 发布作品时由触发器 `guard_works_files()` 复核 `storage.objects` 里三件套真实存在，且 `metadata.size` / `mimetype` 与 `works` 行一致 —— 这就是「后端强校验」在 PG 模式下的落点。
- 前端适配层是 [`src/lib/storage.ts`](../src/lib/storage.ts)：只暴露 `uploadEventCover / uploadWorkObject / removeWorkObjects / createWorkDownloadUrl / getWorkThumbUrl`，业务代码不直接 import 存储 SDK。

---

## 5. 常用命令

```powershell
npm run dev          # 本地开发服务器，固定 http://localhost:5173
npm run build        # 类型检查 + 生产构建，产物在 dist/
npm run preview      # 本地预览构建产物
npm run typecheck    # 类型检查（vue-tsc）
npm run lint         # ESLint（flat config，见 eslint.config.js）
npm run lint:fix     # ESLint 自动修复
npm run format       # Prettier 写入式格式化（.prettierrc.json）
npm run format:check # 只检查格式，CI 用这个
```

> `dev` 端口被占用时会**直接报错而不是自动换端口**（`vite.config.ts` 里设了 `strictPort: true`）。
> 这是刻意的：端口一变，CloudBase 的安全域名与 OAuth 回调就对不上了，不如当场失败。

> 排版规则：**无分号 + 单引号 + 行宽 100 + 尾随逗号**。排版问题交给 Prettier，ESLint 只查代码质量（`eslint-config-prettier` 已关掉所有风格类规则，两边不会打架）。`.prettierignore` 跳过了 `docs/`、`db/`、`public/` 与构建产物。
> **CI**：`.github/workflows/ci.yml` 在推 `main` 与开 PR 时自动跑 `lint` → `format:check` → `typecheck` → `build`（Node 版本取 `.nvmrc`）。

### 5.1 验收清单

新环境下逐项确认：

- [ ] `node -v` 输出 `v24.x`
- [ ] `npm ci` 无报错
- [ ] `npm run dev` 无报错，浏览器能打开 `http://localhost:5173`
- [ ] 主页能看到标题与页脚，深浅色跟随系统
- [ ] 点右上角主题按钮能切换，**刷新后选择被记住**
- [ ] 直接访问 `http://localhost:5173/about` 能正常显示（验证路由）
- [ ] 随便输一个不存在的路径，能看到 404 页而不是白屏
- [ ] `npm run typecheck` 无报错
- [ ] `npm run lint` 与 `npm run format:check` 无报错
- [ ] `npm run build` 成功产出 `dist/`（现在会先跑类型检查，类型错误会挡住构建）
- [x] GitHub 登录 —— 代码与平台配置均已就绪：本地 `http://localhost:5173/`（dev OAuth App + 身份源 `github-dev`，2026-11-17 通过）、线上 `https://hdssibal.top/`（默认身份源 `github`，2026-12-20 通过）。新环境要登录仍须自备 `.env.local`，见 5.2 与第 8 节

### 5.2 登录与 SPA 回退（涉及外部平台配置）

- **安全来源**：在 **云开发控制台 → 环境 → 安全来源**（`https://tcb.cloud.tencent.com/dev#/env/safety-source`）加入 `localhost:5173`（**不带协议**，与端口一起写）。换了端口就要同步改，否则登录请求会被 CORS 拦截。
- **GitHub 回调地址填哪里**（实测结论，容易配错）：CloudBase 会把 `signInWithOAuth` 的 `redirectTo` **原样透传**给 GitHub 作为 `redirect_uri`（可以用 `curl "https://<envId>.api.tcloudbasegateway.com/auth/v1/provider/uri?provider_id=github&state=t&client_id=<envId>&redirect_uri=http://localhost:5173/"` 自行核对返回的 `uri`）。因此 GitHub OAuth App 的 **Authorization callback URL 要填本站地址**（`http://localhost:5173/`），而不是 CloudBase 的 `/auth/v1/callback`；填错会看到 GitHub 的 `Invalid Redirect URI` 页面。
- **回跳地址从哪来**：`src/stores/session.ts` 用 `window.location.origin + BASE_URL` 生成 `redirectTo`，所以换端口、换域名（含 GitHub Pages 项目页域名与自有域名 `hdssibal.top`）都必须同步改 GitHub 回调与安全来源。
- **开发与生产要分开**：GitHub OAuth App 只能登记一个回调地址，本地 `localhost:5173` 与生产域名不能共用一个 App。建议建两个 App（`hdssibal-dev` / `hdssibal-prod`），只切换 Client ID / Secret。
- **没配 `.env.local` 时**：页头登录按钮置灰，正文顶部显示「后端尚未配置」提示；静态页面仍可正常浏览，不会白屏。
- **SPA 回退**：线上托管是 **GitHub Pages**，它不支持重写/回退，所以构建时把 `index.html` 复制成 `404.html`（`vite.config.ts` 的 `spaFallback404`），深链刷新仍由前端路由接管（HTTP 状态码是 404，页面正常）。`public/_redirects` 只对 Cloudflare Pages 有意义，现在用不到但留着；换托管时按目标平台的规则来（见 5.4）。

### 5.3 云函数 `works-audit`（每周存储巡检）

源码在 [`cloudfunctions/works-audit/`](../cloudfunctions/works-audit/index.js)，**前端构建不涉及它**（`vite build` 只打包 `src/`）。

| 配置 | 值 |
|---|---|
| 运行环境 | SCF / Nodejs20.19 / 256 MB / 超时 60 s |
| 入口 | `index.main` |
| 触发器 | 定时 `weekly-audit`，7 段 cron `0 0 3 * * 1 *`（每周一 03:00） |
| 环境变量 | `TCB_ENV_ID`、`AUDIT_API_KEY`、`AUDIT_BUCKET`（默认 `works`）、`ORPHAN_GRACE_HOURS`（默认 24）、`ALERT_TOTAL_BYTES`（默认 10 GiB）、`DRY_RUN`（true 时只报告） |

- **`AUDIT_API_KEY` 是 CloudBase API Key（service_role，绕过 RLS），只放在云函数环境变量里**，绝不进前端或仓库（与红线 1 同一条）。
- 改完源码怎么上线：把 `cloudfunctions/works-audit/` 打包成 zip → 用 `getFunctionUploadUrl` 拿上传地址 → PUT 上去 → `updateFunctionCode` 带 `code`（或用控制台上传）。用 MCP 时三步都在两个工具里：`queryFunctions(action="getFunctionUploadUrl")` → PUT → `manageFunctions(action="updateFunctionCode")`。
- 想立刻跑一次：控制台「云函数 → works-audit → 测试」，或 MCP `manageFunctions(action="invokeFunction", functionName="works-audit", params={})`；结果在控制台「存储巡检」页签（数据在 `public.storage_audits`，只有管理员能读）。
- 只报告不删对象：把 `DRY_RUN` 设为 `true`。

### 5.4 部署上线（GitHub Pages，免备案）

2026-12-20 起静态站托管在 **GitHub Pages**（仓库是公开仓库，GitHub Free 即可用；服务器在境外，**不需要 ICP 备案**，用 `*.github.io` 或自有域名都不用）。

| 项 | 值 |
|---|---|
| 站点地址 | **`https://hdssibal.top/`**（自有域名，根路径；旧的 `https://foliage-0x76.github.io/hdssibal/` 由 GitHub 重定向过来） |
| 触发方式 | push `main` 或手动 `workflow_dispatch` → `.github/workflows/deploy.yml`（build → `upload-pages-artifact` → `deploy-pages`） |
| 子路径 | 现在是根路径（`vite.config.ts` 默认 `base: '/'`，workflow 里 `VITE_BASE: /`）；若回到项目页子路径就设 `VITE_BASE=/hdssibal/` |
| 自定义域名 | `public/CNAME` 写 `hdssibal.top`；DNS 在阿里云（`dns9/dns10.hichina.com`）配：**apex 4 条 A** 记录 → `185.199.108.153` / `185.199.109.153` / `185.199.110.153` / `185.199.111.153`（可选 4 条 AAAA → `2606:50c0:8000::153` 等），**`www` CNAME** → `foliage-0x76.github.io`；然后在仓库 Settings → Pages → Custom domain 填 `hdssibal.top` → 等 DNS check 通过 → 勾 **Enforce HTTPS** |
| 深链回退 | GitHub Pages 不支持重写 → 构建时把 `index.html` 复制成 `404.html`（`vite.config.ts` 里的 `spaFallback404`）。深链能正常显示，**但 HTTP 状态码是 404** |
| 缓存 / 响应头 | 不可配置：全站 `Cache-Control: max-age=600`（部署后最多 10 分钟生效），也加不了 CSP 等自定义头 |
| 构建变量 | 公开的 `VITE_*` 直接写在 workflow 的 `env` 里（它们本来就会进 `dist/*.js`）；`VITE_AUTH_PROVIDER` 线上留空 = 用默认 `github` 身份源 |
| robots.txt | 根路径下已生效（`https://hdssibal.top/robots.txt`）；此前在 `/hdssibal/` 子路径下不生效 |
| 回滚 | Actions 里重跑旧 commit 的 workflow，或 revert 后 push |

**一次性人工配置（首次上线 + 换自有域名，⚠️ 必须你在网页上点）**

1. 仓库 **Settings → Pages → Build and deployment → Source** 选 **GitHub Actions**（不选的话 deploy job 会失败）。
2. **CORS：体验版加不了安全域名 → 用云函数做反向代理**。2026-12-20 实测：`foliage-0x76.github.io` / `hdssibal.top` 不在 CloudBase「安全来源」白名单里时，网关对预检直接 **403**；而「安全来源」的增删被体验版套餐拦住（`manageEnv addSecurityDomain` 与控制台都报「当前套餐无法执行此操作」）。`localhost` 是平台特例，所以本地开发不受影响。解决方式见下面的「api-proxy」小节（`ALLOWED_ORIGINS` 已含 `https://hdssibal.top`、`https://www.hdssibal.top`、pages 域名与两个 localhost）。
3. **线上登录**：GitHub OAuth App（线上那个）的 Homepage URL 与 Authorization callback URL 都填 **`https://hdssibal.top/`**（换域名后要把原来的 `https://foliage-0x76.github.io/hdssibal/` 改成新域名，CloudBase 默认 `github` 身份源不用改）。回调地址要和前端 `redirectTo`（`location.origin + BASE_URL`）逐字一致。
   - 本地 `http://localhost:5173` 用另一个 dev OAuth App + CloudBase 额外身份源 `github-dev`（`.env.local` 里 `VITE_AUTH_PROVIDER=github-dev`）。
     **控制台里 GitHub 只有固定的一项、加不了第二个**（2026-12-20 实测），但 CloudBase API 允许额外的 OAuth 身份源：已用 `manageAppAuth addProvider`（`providerType=OAUTH`、`providerId=github-dev`、config 带 dev App 的 ClientId / ClientSecret 与 GitHub 的四个 endpoint / RequestParametersMap）建好并配好 dev App 凭据，本地授权页可达。
     换凭据时注意：`updateProvider` 的 config 不认 `ClientId` / `AuthorizationEndpoint` 这些字段（报 `not recognized`），所以改法是 **`deleteProvider` → `addProvider` 重建**。dev App 的 Client Secret 只在云开发控制台 / 本机环境里，不进仓库。
4. 上线验收：打开 `https://hdssibal.top/` → 直接访问 `/events/2026-test` 刷新不白屏 → 登录 → `/admin` 七页签 → 报名 / 投稿 / 评分 / 评论 / 删除自己作品 走一遍。

**api-proxy：给 GitHub Pages 用的 CORS 反向代理（过渡方案）**

前端构建时注入 `VITE_API_PROXY`（workflow 里已写），`src/lib/cloudbase.ts` 会用 SDK 的 `registerEndPointWithKey` 把 `GATEWAY`（rdb / storage）与 `CLOUD_API`（auth）都指向代理；代理把请求原样转发到 CloudBase 网关并补 CORS 头。

| 项 | 值 |
|---|---|
| 源码 | [`cloudfunctions/api-proxy/`](../cloudfunctions/api-proxy/index.js)（零依赖 Node，`exports.main`） |
| 类型 / 运行时 | Event 式 SCF 云函数 / Nodejs20.19 / 256 MB / 超时 20 s / 入口 `index.main` |
| 环境变量 | `UPSTREAM=https://<envId>.api.tcloudbasegateway.com`、`ALLOWED_ORIGINS=https://foliage-0x76.github.io,http://localhost:5173,http://localhost:4173` |
| 网关路由 | `hdussibal-hub-d4gxun6ord88517e8-1306999884.ap-shanghai.app.tcloudbase.com` 的 `/` → 上游 SCF `api-proxy`；**启用路径透传**、关闭跨域校验（`enableSafeDomain=false`，CORS 头改由函数自己回）、关闭访问鉴权 |
| 行为 | 剥掉 `Origin / Referer / Cookie` 再转发（免得网关当浏览器请求）；文本/JSON 直接回，二进制（mp3 / png / webp）用 base64 回；响应去掉 `content-encoding` / `content-disposition`（默认域名会给非导航请求加 `Content-Disposition: attachment`） |
| 签名地址 | `storage.ts` 的 `viaProxy()` 会把 `createWorkDownloadUrl()` 返回的签名地址域名换成代理，作品详情页取 maidata.txt、下载打包三件套都要经它（缩略图 / 封面走 `<img>`，不需要 CORS，仍直连） |
| ⚠️ 尺寸上限 | SCF 的事件与返回值各约 6 MB，而二进制要 base64（×1.33）→ **单个文件约 4 MB 以内才走得通代理**（上传与下载都算）。现在库里文件都 < 1 MB；等有 4 MB 以上的 mp3 时得升级到个人版把安全域名加上 |
| 权限 | 代理不做任何鉴权，权限仍由 CloudBase 的 JWT + RLS 决定 |

- 改代理代码后的上线方式与 `works-audit` 一样（5.3：`getFunctionUploadUrl` → PUT zip → `updateFunctionCode` 带 `code`），zip 根目录就是 `index.js` + `package.json`。
- 换了前端域名（比如以后买自有域名）要同步改 `ALLOWED_ORIGINS` 与 workflow 里的 `VITE_API_PROXY` 无关（代理地址不变）。
- **以后把环境升到个人版**（可以做安全域名 + 自定义域名）后，这个代理就可以退役：删掉 workflow 里的 `VITE_API_PROXY`、把域名加进「安全来源」、删掉路由与云函数即可。

> 另外两个被否掉的做法：① **CloudBase 默认域名托管**（`manageApps` 的 `*.webapps.tcloudbase.com` 或静态托管的 `*.tcloudbaseapp.com`）：白名单里本来就有，接口能通，但每个新访客都会先弹腾讯云「风险提醒」中间页（测试域名、内容未审核），且深链直接返回 COS 的 `404 NoSuchKey`（没有 SPA 回退）；② 升级套餐到个人版（¥39.9/月，超出预算）。

> `public/_redirects` 只对 Cloudflare Pages 有意义，GitHub Pages 不看它（留着无害，万一换托管还可用）。
> **云函数 `works-audit` 不在 `npm run build` 里**，前端上线不影响它；它的部署见 5.3。
> 想换回 CloudBase 静态托管或 Cloudflare Pages 时：改 workflow 里的发布步骤即可，代码侧只有 `VITE_BASE` 与 404 副本这两点差异。

---

## 6. 协作规范

### 6.1 分支与提交

| 事项 | 约定 |
|---|---|
| 主干分支 | `main`（受保护，只接受 PR 合入） |
| 分支命名 | `feat/<简述>`、`fix/<简述>`、`docs/<简述>`、`chore/<简述>` |
| 提交信息 | 建议 `type(scope): 描述`，例如 `feat(submit): 增加三件套文件名与容量就地校验` |
| 提交粒度 | 一次提交只做一件事，便于 review 与回滚 |

### 6.2 PR 流程

1. 从最新 `main` 切分支；
2. 本地跑通第 5.1 节验收清单；
3. 推送并开 PR，说明**改了什么、为什么改、怎么验证**；
4. 至少 1 名协作者 review 后合入 `main`；
5. 合入 `main` 会自动触发 CI 与 GitHub Pages 部署（`.github/workflows/deploy.yml`）。

**PR 自查项**

- [ ] 本地 `npm run lint`、`npm run format:check`、`npm run typecheck` 与 `npm run build` 均通过
- [ ] 是否新增/修改了依赖？→ 同步更新本文档与 `package-lock.json`
- [ ] 是否新增/修改了环境变量？→ 同步更新 `.env.example`
- [ ] 是否改动了表结构或 RLS 策略？→ 必须走迁移脚本（见 6.3）
- [ ] 是否引入了服务端密钥到前端？→ 禁止
- [ ] 是否改动了对协作者有影响的行为？→ 同步更新本文档

### 6.3 数据库变更（**易错项**）

- 表结构与 RLS 策略**一律用迁移脚本管理**，禁止在控制台手工改线上表；
- 每条 RLS 策略都要同时想清 `USING`（能读哪些行）与 `WITH CHECK`（能写成什么样）两侧；
- 角色判定统一查询 `profiles.role`，**不信任前端传来的任何角色字段**；
- 改完策略后，用**三种身份**各回归一轮：匿名 / 普通登录用户 / 管理员，逐项确认越权读写被拒。

### 6.4 代码约定

- **语言**：TypeScript，避免 `any`；数据模型与 RLS 相关的类型应显式声明。
- **文案**：中文硬编码，**不引入 i18n**；文案要口语化，避免把技术黑话暴露给选手。
- **样式**：颜色全部走 CSS 变量，不得在组件里写死色值，以保证主题切换不重绘组件树。
- **动效**：只用于状态反馈与悬停，且尊重 `prefers-reduced-motion`。
- **图片**：必须有 `alt`，装饰图用 `alt=""`。
- **外链渲染**：统一带 `target="_blank"` 与 `rel="noopener noreferrer nofollow"`。
- **用户输入**：按纯文本或净化后的 Markdown 渲染，杜绝 HTML 注入。
- **文件命名**：组件用 `PascalCase.vue`，工具函数用 `camelCase.ts`。
- **排版**：交给 Prettier（无分号 / 单引号 / 行宽 100）；提交前跑 `npm run format`，ESLint 只查质量问题（`npm run lint`）。
- **不提交**：`dist/`、`node_modules/`、`.env.local`（均已在 `.gitignore` 中）。

---

## 7. 常见问题排查

| 现象 | 可能原因 | 处理 |
|---|---|---|
| `node` / `npm` / `git` 报「无法将…项识别为 cmdlet、函数…」 | 还没装，或装完没重开终端 | 关掉并重开 PowerShell；仍不行按第 3 章对应小节安装 |
| 刚装完 Node，`node -v` 还是旧版本或找不到 | 旧终端仍用旧 PATH；或 PATH 里有多个 Node | 重开终端；用 `where.exe node` 看实际命中的是哪一个 |
| `winget` 命令无法识别 | 系统缺「应用安装程序」 | Microsoft Store 装「应用安装程序」，或改用各节给出的官网安装包 |
| `nvm use` 报符号链接 / 权限错误 | nvm-windows 需要管理员权限 | 以管理员身份运行 PowerShell 再执行 |
| PowerShell 报「无法加载文件 …\npm.ps1，因为在此系统上禁止运行脚本」 | 脚本执行策略是默认的 `Restricted` | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`（**不需要管理员**），然后**新开**终端；想临时绕过也可直接跑 `npm.cmd run dev` |
| `npm install` 长时间无进度或超时 | 默认源在国内较慢 | `npm config set registry https://registry.npmmirror.com` 后重试 |
| `git clone` 提示认证失败 / 403 | 未登录 GitHub，或没有仓库写权限 | 重开会触发浏览器授权；权限问题见第 2 章找维护人邀请 |
| `git status` 显示大批文件被修改但你没动过 | 换行符差异（`core.autocrlf` 未开） | `git config --global core.autocrlf true`，然后 `git checkout .` 丢掉这批假改动 |
| `npm run dev` 报 Node 版本错误 | Node 版本不满足要求 | `nvm use`，或按第 3.2 节确认版本 |
| `npm ci` 报锁文件与 `package.json` 不一致 | 有人改了依赖但没提交锁文件 | 临时改用 `npm install`，然后补交 `package-lock.json` |
| 端口 5173 被占用，`npm run dev` 直接报错 | `strictPort` 生效 | 关掉占用端口的进程；必须换端口时改 `vite.config.ts`，**并同步更新重定向白名单** |
| 页面能开但登录失败 / 停在回调 | 重定向白名单缺本地地址 | 加入 `http://localhost:5173` |
| 登录按钮是灰的，顶部提示「后端尚未配置」 | `.env.local` 缺失或仍是 `.env.example` 的占位值 | 填入真实 `VITE_CLOUDBASE_ENV_ID` 与 `VITE_CLOUDBASE_PUBLISHABLE_KEY` 后**重启** dev server |
| 登录报 `Invalid Redirect URI`（GitHub 页面） | GitHub OAuth App 的回调地址与 `redirectTo` 不一致（常见：填成了 CloudBase 的 `/auth/v1/callback`） | 把 GitHub 的回调地址改成本站地址 `http://localhost:5173/`，见 5.2 |
| 登录报 CORS / `No 'Access-Control-Allow-Origin'` | `localhost:5173` 没加入 CloudBase **安全来源**，或写成了带协议的 URL | 环境 → 安全来源 → 添加 `localhost:5173`（不带 `http://`） |
| 接口返回 `INVALID_ENV` | `.env.local` 里的环境 ID 填成了**环境名称**或别名 | 环境总览复制真正的「环境 ID」（形如 `hdssibal-hub-1gxxxxxx`），改完重启 dev server |
| 登录失败提示找不到 provider / 身份源 | OAuth 身份源的 Id 不是 `github`，或身份源未启用 | 控制台把身份源 Id 设为 `github` 并启用，或同步修改 `src/stores/session.ts` 里的 `provider` |
| 投稿时提示「文件不合法」但说不出原因 | 校验只做了扩展名，没做文件名 / magic bytes / 编码 / 总容量 | 按 REQUIREMENTS 6.3 的校验清单逐项实现，错误提示必须指明文件与修正方式 |
| 上传成功但作品页 404 / 图片裂开 | 对象路径与 `works` 表记录不一致，或 bucket 读权限没开 | 核对 `works/{work_id}/{固定文件名}` 约定；检查 `storage.objects` 的 RLS 与 bucket 可见性 |
| 上传报 `STORAGE_BUCKET_NOT_FOUND` | PG 模式下没有 legacy 存储桶（`uploadFile` 走不通） | 按 4.3 建桶 + 写 RLS；bucket 名在 `VITE_CLOUDBASE_COVERS_BUCKET` / `VITE_CLOUDBASE_WORKS_BUCKET` |
| 上传返回 403，body 里没有可读信息 | `storage.objects` 上没有 INSERT policy，或 bucket 不是 `public`（`covers`），或用户未报名 / 不在投稿期（`works`） | 执行 `0004` / `0006` 迁移；确认已报名且处于投稿窗口 |
| 封面地址 403 / 卡片封面裂图 | 缺少公开读 policy（`public` 字段本身不放开读权限） | 补 `storage_objects_public_read` 策略 |
| 作品墙缩略图 403 / `ERR_BLOCKED_BY_ORB` | 用了私有桶的 `/object/public/...` 直链 | 改用 `createWorkThumbUrls()`（签名地址）；确认 `storage_objects_works_thumb_anon` 策略存在 |
| 发布作品报「三件套尚未上传完整」 | `storage.objects` 里没有对应三行，或路径和 `works` 行不一致 | 确认三个对象都已上传成功、路径为 `{workId}/track.mp3` 等固定名 |
| 发布作品报「上传的文件大小或类型与声明不一致」 | `metadata.size` / `mimetype` 与 `works` 行不符 | 检查上传时传入的 `contentType`（`audio/mpeg`、`text/plain`、`image/png`、`image/jpeg`） |
| 投稿报「这首曲子本届已经有人投过」 | 同届 `track_sha256` 唯一约束命中 | 换曲子或确认是否重复投稿 |
| RPC 报 `SyntaxError: Unexpected token ... is not valid JSON` | plpgsql 函数返回了标量（如 `uuid`），SDK 会把裸标量当 JSON 解析 | 把函数改成 `RETURNS void`，或返回 `jsonb`；改返回类型需先 `DROP FUNCTION` |
| 环境变量读到 `undefined` | 变量名少了 `VITE_` 前缀 | 改名后**重启** dev server |
| 改了 `.env.local` 不生效 | 环境变量是构建时注入 | 重启 dev server |
| 主题切换后刷新又变回去 | `localStorage` 不可用（隐私模式等） | 属预期降级，会回落到跟随系统 |
| 改了 CSS / TS 但页面还是旧样式 | Vite dev server 的文件监听漏了这次外部写入（用编辑器/Git 之外的脚本改文件时偶发） | 重启 `npm run dev`，或触碰一下文件（改 mtime）后刷新页面 |
| 本地直接访问 `/about` 或在该页刷新得到 404 | 本地没走 SPA 回退（`public/_redirects` 只对 Cloudflare Pages 有意义） | 本地直接用 `npm run dev` / `npm run preview`；线上靠构建产出的 `404.html`，见 5.2、5.4 |
| 构建通过但线上白屏 | 路由模式与托管平台回退规则不匹配 | 线上是 GitHub Pages：确认 `dist/` 里有 `404.html`（`vite.config.ts` 的 `spaFallback404`），路径与 `VITE_BASE` 一致 |
| 本地构建正常，GitHub Actions 构建失败 | 线上 Node 版本与本地不一致，或 `npm ci` 过不了锁文件校验 | workflow 用 `node-version-file: .nvmrc`（24）；本地先跑一次 `npm ci && npm run build` 复现 |
| 权限校验在本地「没生效」 | 本地连的是开发项目，或改动未写成迁移脚本 | 核对项目地址与迁移状态 |
| PowerShell 里命令输出中文乱码 | 控制台编码不是 UTF-8 | 在 `$PROFILE` 里加 `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8` |

---

## 8. 当前进度与遗留项（**开工前请先看这节**）

**M0–M8 全部完成并已上线**（2026-12-27 定稿）：站点 <https://hdssibal.top/> 由 GitHub Pages 托管（5.4），后端在腾讯云 CloudBase（上海 / PG 模式）。

已完成的范围（详见 REQUIREMENTS 第 13 章与仓库根 [`TODO.md`](../TODO.md)）：脚手架与 GitHub 登录；活动申请与审核（主催改活动直接生效 + 有投稿后锁赛制，见迁移 `0017`）；报名；投稿三件套（含投稿期内的编辑与删除）；作品墙分页与排序；12 分制评分与排行榜；评论长楼层折叠；往届归档页（`/archive`）；控制台管理后台（七页签，含存储巡检）；每周 Storage 对账云函数 `works-audit`；工程侧 ESLint / Prettier / CI 四关、SEO 元信息与 LCP 优化；三身份越权回归与真实登录态实测记录见 REQUIREMENTS 12.4；M8 试运行见 [`final-report/M8试运行记录.md`](./final-report/M8试运行记录.md)。邮件通知已按需求方要求从需求列表移除（REQUIREMENTS 6.9），遗留的 `public.notifications` 表与 `profiles.notify_email` 列已从控制台手工 DROP（2026-12-20）。

**已知遗留（都不阻断上线）**：

| 遗留项 | 影响 / 处理时机 |
|---|---|
| 单元测试套件未入库 | 目前只有 `eventStatus` 纯函数的 15 条用例（本地跑，覆盖率 100%）；后续补 vitest 并入库 |
| 写路径并发压测未做 | M8 只压了读路径（400 用户 / 2,400 请求 0 失败）；投稿与评分写入的并发没压 |
| `api-proxy` 单文件约 4 MB 上限 | 现有作品都 < 1 MB；出现 4 MB 以上的 mp3 时升级个人版、把 `hdssibal.top` 加进安全来源，然后退役代理（见 5.4） |
| 环境仍是免费体验版 | 有 6 个月到期限制；正式对外运营前升个人版（见 REQUIREMENTS 12.2） |
| 阶段报告 1–4 号未回填终期口径 | 平台选型、数据表数量按当时口径写成；终期口径以 5–7 号与 REQUIREMENTS 为准 |

> 具体待办与验收标准的执行记录见仓库根的 [`TODO.md`](../TODO.md)，里程碑见 [`REQUIREMENTS.md`](./REQUIREMENTS.md) 第 13 章。

---

## 9. 本文档的更新责任

- 任何改动**依赖、环境变量、外部服务配置、协作流程**的 PR，**必须在同一个 PR 内更新本文档**。
- 每次有新协作者加入，请让他照本文档从零做一遍；**卡住的每一步都当场改文档**。
- 定期复核：迁移脚本与 RLS 有变更时，同步检查第 6.3 节是否仍然准确。
