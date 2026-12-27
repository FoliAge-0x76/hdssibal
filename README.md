# 高清兔子杯 HD Ssibal Cup 在线比赛会场

在线谱面创作比赛会场：选手投稿作品、观众公开评分、实时排行榜，支持多届长期运营。

> **项目状态：M0 基建中** —— 脚手架与 GitHub 登录代码已就位（后端已切到腾讯云 CloudBase）；填入 CloudBase 环境信息（`.env.local`）后才能完成登录验收，业务功能尚未开放。
> 里程碑见 [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md) 第 13 章，当前缺口见 [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) 第 8 节。

## 文档

| 文档                                                | 内容                                                               | 读者           |
| --------------------------------------------------- | ------------------------------------------------------------------ | -------------- |
| [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md)      | 需求报告：业务流程、页面结构、数据模型、技术选型、里程碑           | 所有人         |
| [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md)        | 开发环境准备与协作指南                                             | **参与开发者** |
| [`TODO.md`](TODO.md)                                | 待办清单与验收标准                                                 | 参与开发者     |
| [`docs/final-report/`](docs/final-report/README.md) | 终期验收材料：大报告 / 项目执行记录 / 团队沟通记录的骨架与写作要求 | 全组           |

## 技术栈

Vue 3 · Vite · TypeScript · Pinia · Vue Router · 腾讯云 CloudBase（PG 模式：Auth + PostgreSQL + RLS + 云存储）· Cloudflare Pages

## 本地开发

需要 Node 24 LTS（见 `.nvmrc`）。Git / Node / VS Code 的安装步骤见下方文档。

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

> 完整的环境准备、协作规范与排障表见 [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md)。
