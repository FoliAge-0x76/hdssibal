# 高清兔子杯（HD Ssibal Cup）在线谱面创作赛会场

> 软件工程课程设计 · **第 4 组**：24050714 吴俞寰 · 24050712 孙浩博 · 24050731 陈冠宇 · 24050723 杨棋冰

面向校内音游（舞萌 DX）社区的**在线谱面创作赛会场**：选手上传三件套作品（`track.mp3` + `maidata.txt` + `bg.png`/`bg.jpg`，合计 ≤ 10 MB），观众用 GitHub 账号登录后公开评分（12 分制 6 星、可半星），排行榜实时聚合，支持多届长期运营与往届归档。

**线上站点：<https://hdssibal.top/>** —— 前端托管在 GitHub Pages（境外节点，免 ICP 备案），后端是腾讯云 CloudBase（上海地域，PostgreSQL 模式）。

## 项目状态

**M0–M8 全部完成并已上线**（最终确认 2026-12-27）。

| 维度     | 现状                                                                                                        |
| -------- | ----------------------------------------------------------------------------------------------------------- |
| 里程碑   | M0 立项与基建 → M8 试运行 九个里程碑全部达成（见 [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md) 第 13 章）  |
| 功能     | 报名 / 投稿三件套 / 作品墙 / 12 分制评分 / 排行榜 / 评论 / 往届归档 / 活动申请与审核 / 管理后台七页签       |
| 数据     | 9 张业务表 · 29 个索引 · 30 条 RLS 策略 · 16 个数据库函数 · 2 个存储桶 · 17 个迁移脚本                      |
| 代码     | 18 个页面 / 12 个组件 / 13 个业务库模块（`src/` 共 51 个源文件）· 2 个云函数                                |
| 测试     | CI 四关 + 三身份越权回归 + 手工黑盒 + 纯函数用例；M8 试运行 400 用户 / 2,400 请求 0 失败、p95 181 ms        |
| 遗留问题 | 单元测试套件未入库；写路径（投稿 / 评分写入）并发压测未做；`api-proxy` 单文件约 4 MB 上限（升套餐后可退役） |

## 文档

| 文档                                                | 内容                                                                                                                           | 读者           |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md)      | 需求报告（定稿）：业务流程、页面结构、数据模型、技术选型、里程碑、决策记录                                                     | 所有人         |
| [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md)        | 开发环境准备、常用命令、上线部署（5.4）与协作规范                                                                              | **参与开发者** |
| [`TODO.md`](TODO.md)                                | 全部任务与验收标准的执行记录                                                                                                   | 参与开发者     |
| [`docs/final-report/`](docs/final-report/README.md) | 终期验收材料：项目总体报告 / 项目执行记录 / 团队沟通记录 + M8 试运行记录 + 答辩 PPT                                            | 全组、评审     |
| [`docs/diagrams/`](docs/diagrams/README.md)         | 各阶段报告的 Mermaid 图形源（`diagrams/` 需求、`design/` 设计、`impl/` 实现）                                                  | 全组           |
| `docs/第4组 1~7-*.doc`                              | 课程提交用的 Word 报告：1 项目计划 · 2 需求分析 · 3 系统设计 · 4 实现与测试 · 5 项目执行记录 · 6 团队沟通记录 · 7 项目总体报告 | 评审           |

> 阶段报告（1–4 号）是各阶段当时的成品，其中的平台选型与数据表数量按当时口径写成；终期口径以 5–7 号与 `docs/REQUIREMENTS.md` 为准。

## 技术栈

| 层       | 选型                                                                                       |
| -------- | ------------------------------------------------------------------------------------------ |
| 前端     | Vue 3 · Vite · TypeScript · Pinia · Vue Router（SPA，路由含登录守卫）                      |
| 样式     | 原生 CSS + CSS 变量（深色音游风，深浅色切换）                                              |
| 后端     | 腾讯云 CloudBase（上海 / PG 模式）：GitHub OAuth 身份认证 + PostgreSQL + 行级安全 + 云存储 |
| 数据库   | PostgreSQL 15 + RLS（30 条策略）+ 触发器 + `SECURITY DEFINER` 函数（16 个）                |
| 静态托管 | GitHub Pages（`.github/workflows/deploy.yml`，push `main` 自动构建发布）                   |
| 云函数   | `api-proxy`（CORS 反向代理，过渡方案）· `works-audit`（每周一 03:00 存储巡检）             |
| 定时任务 | `works-audit` 的 SCF 定时触发器 `weekly-audit`（7 段 cron `0 0 3 * * 1 *`）                |

## 本地开发

需要 Node 24 LTS（见 `.nvmrc`）。Git / Node / VS Code 的安装步骤见 [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) 第 3 章。

```powershell
npm ci        # 按 package-lock.json 安装依赖
npm run dev   # 浏览器打开 http://localhost:5173
```

提交前自查（CI 在推 `main` 与 PR 时会自动跑同样的四步）：

```powershell
npm run lint          # ESLint
npm run format:check  # Prettier 格式检查（`npm run format` 可直接写入格式化）
npm run typecheck     # vue-tsc
npm run build         # 类型检查 + 生产构建
```

## 目录结构

```
.github/workflows/   CI（lint / format / typecheck / build）与 GitHub Pages 部署
src/                 前端源码：views(18) · components(12) · lib(13) · composables(2) · stores(1) · router · styles
cloudfunctions/      云函数：api-proxy（CORS 代理）· works-audit（每周存储巡检）
db/migrations/       17 个可重复执行的迁移脚本（表 / RLS / 函数 / 触发器 / 存储桶）
db/seed/             测试活动种子数据（2026-test 等）
public/              CNAME(hdssibal.top) · robots.txt · favicon.svg · _redirects（备用）
docs/                需求报告、开发指南、各阶段报告的配图与 Word 文档、终期验收材料
```

> 完整的环境准备、协作规范与排障表见 [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md)。

## 部署一览

| 项           | 值                                                                                         |
| ------------ | ------------------------------------------------------------------------------------------ |
| 站点         | <https://hdssibal.top/>（`public/CNAME`；阿里云 DNS；GitHub Pages + Enforce HTTPS）        |
| 部署         | push `main` → `.github/workflows/deploy.yml` 构建并发布（构建变量为公开的 `VITE_*`）       |
| 深链回退     | 构建时把 `index.html` 复制成 `404.html`（GitHub Pages 的固有限制，HTTP 状态码 404）        |
| 前端环境变量 | 公开值写在 workflow `env` 里；`.env.local` 只用于本地（模板见 `.env.example`）             |
| 密钥红线     | 前端只允许出现 `VITE_CLOUDBASE_PUBLISHABLE_KEY`；API Key（service_role）只存云函数环境变量 |

部署与人工配置的完整步骤见 [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) 5.4。
