# TODO

> 任务与验收标准的执行记录。**已知遗留**见 [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) 第 8 节，里程碑见 [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md) 第 13 章。
> 约定：完成一项就把 `[ ]` 改成 `[x]`，并在同一个 PR 里更新上面两份文档。

**状态（2026-12-27 定稿）：M0–M8 全部完成并已上线** —— 线上 <https://hdssibal.top/>。下方 66 条已勾选为本学期实际完成项；剩余 **5 条未勾选**均为**遗留 / 可选**（不阻断上线与验收），集中在文末「3.2 遗留项」。

---

## 0. 前置：装齐本机工具链（Windows）

项目已统一到 **Node 24 LTS**（`.nvmrc` = `24`，`package.json` 的 `engines` = `>=24`）。
Git / Node / VS Code 的安装命令与验证步骤见 [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) 第 3 章。

- [x] `git --version`、`node -v`（`v24.x`）、`npm -v` 三条均有输出
- [x] 在仓库根执行一次 `npm install`，把 `@supabase/supabase-js` 写入锁文件
- [x] 把更新后的 `package-lock.json` 一并提交

### 关于 `npm install` 与 `npm ci`

锁文件曾经落后于 `package.json`（缺少 `@supabase/supabase-js`），当时 `npm ci` 会报「锁文件与 `package.json` 不一致」。现已用 `npm install` 同步完成，此后统一用 `npm ci` 安装。

---

## 1. 类型检查并入构建

`build` 已改为「先类型检查再打包」，类型错误会直接让部署构建失败。

- [x] 确认 `npm run typecheck` 通过
- [x] 把 `package.json` 的 `build` 改为 `vue-tsc --noEmit -p tsconfig.json && vite build`
- [x] 同步更新 `docs/DEVELOPMENT.md` §5 与 `README.md` 的措辞

**验收**：故意在任一 `.ts` 文件里写一个类型错误，`npm run build` 必须失败。

---

## 2. CloudBase 客户端接入 + GitHub 登录闭环（v1.3 已切到腾讯云）

这是让 M0 验收真正通过的最后一块。

### 2.1 客户端接入

- [x] 新建 `src/lib/cloudbase.ts`，用 `cloudbase.init` 读取 `VITE_CLOUDBASE_ENV_ID` / `VITE_CLOUDBASE_REGION` / `VITE_CLOUDBASE_PUBLISHABLE_KEY`
- [x] 缺少变量时抛出**带明确提示**的错误，而不是静默得到 `undefined`（占位值同样按未配置处理）
- [x] 环境变量类型已在 `src/env.d.ts` 中声明
- [x] 只注册用到的 SDK 模块（app + auth），首包 gzip ≈ 131 KB

### 2.2 登录闭环

- [x] 新建 `src/stores/session.ts`（Pinia）：保存 session、监听 `onAuthStateChange`、提供 `signInWithGitHub` 与 `signOut`
- [x] 在页头加入「使用 GitHub 登录 / 退出」按钮与用户头像（未配置时按钮置灰并提示原因）
- [x] 开通 CloudBase 环境（**上海 / PostgreSQL 模式**），记录环境 ID 并创建 Publishable Key，写入 `.env.local`
- [x] 添加 OAuth 2.0 身份源（Id = `github`），填 GitHub OAuth App 的 Client ID / Secret
- [x] GitHub OAuth App 的回调地址填**本站地址**（`http://localhost:5173/`，见 REQUIREMENTS 10.2 与 DEVELOPMENT 5.2）
- [x] 把 `localhost:5173`（不带协议）加入 CloudBase **安全来源**
- [x] 去掉 `docs/DEVELOPMENT.md` §5.1 验收清单里登录项的 ⏳ 标记

**验收**：能完成一次 GitHub 授权并回到站内；**刷新页面后仍保持登录态**；退出后回到未登录态。

**当前状态**：**已通过**（2026-11-17 实测：GitHub 授权回站、页头显示头像与昵称、刷新仍登录、可退出）。注意 GitHub OAuth App 的回调地址要填**本站地址** `http://localhost:5173/`，详见 DEVELOPMENT 5.2。

**红线**：前端只允许出现 `VITE_CLOUDBASE_PUBLISHABLE_KEY`。CloudBase **API Key**（service_role 等价）会绕过全部 RLS，一律不得进入前端产物或带 `VITE_` 前缀。

---

## 3. 之后（详见 DEVELOPMENT §8）

> **v1.2 需求变更（2026-11-14）**：投稿改为**平台托管三件套**（`track.mp3` + `maidata.txt` + `bg.png`/`bg.jpg`，合计 ≤ 10 MB），原「外链 + 域名白名单 + 提取码」方案作废。详见 REQUIREMENTS 17.1、17.3、17.12～17.16。

- [x] 数据表结构与 RLS 策略（含 `works` 的文件字段与 `total_bytes` 约束）—— `db/migrations/0001_init.sql` 已在 CloudBase 应用（migration 20261117000002）
- [x] 测试活动种子数据 —— `db/seed/0002_test_event.sql` 已执行（slug `2026-test`）
- [x] 时间点 / 归档回归测试活动 —— `db/seed/0003_test_stage_events.sql` 可反复执行（7 届 `test-*`：即将开始 / 报名中（投稿未开始）/ 投稿中 / 评分中 / 已结束×2 / 12 分钟自动走完全程；验证完已清理：`delete from public.events where slug like 'test-%';`）
- [x] 活动申请与审核流（`event_requests` 表、审核 RPC、`/events/new`、`/admin/reviews`，见 REQUIREMENTS 8.10）
- [x] 云存储 `covers` bucket + RLS（`db/migrations/0004_event_cover_storage.sql`）；活动封面上传与卡片展示已实测
- [x] 把 migration `0003_event_requests` 的 SQL 补进 `db/migrations/`（2026-12-20 用 `managePgDatabase action=migrationDetail` 取回，见 `db/migrations/0003_event_requests.sql`；注意其中 `approve_event_request` 的返回类型已由 0005 改为 void）
- [x] 三身份回归（匿名 / 普通用户 / 管理员逐项验证越权被拒）—— 2026-12-20 用 `set local role` + `request.jwt.claims` + 事务回滚跑了一遍完整矩阵（见 REQUIREMENTS 12.4 的清单）：匿名读不到评分 / 评论 / 审计 / 申请且不能写评论；普通用户改不了活动与他人作品、提不了角色、调不了控制台 RPC、替别人提不了申请；管理员全量可见。**顺带发现并修掉一处策略缺口**：`event_requests_insert_own_pending` 没有限定 `target_event_id` 归主催所有，任何登录用户都能替别人的活动提交删除申请，已由 `db/migrations/0015_event_request_owner_guard.sql` 收紧
- [x] Storage：建 `works` bucket + RLS + 发布校验触发器（`db/migrations/0006_works_storage.sql`）
- [x] `src/lib/storage.ts` 扩展为三件套适配层（`uploadWorkObject` / `removeWorkObjects` / `createWorkDownloadUrl` / `getWorkThumbUrl`）
- [x] 活动列表页 `/events` 与活动会场页 `/events/:slug`（封面 + 倒计时 + 五时间点时间轴 + 规则渲染 + 报名名单 + 作品墙 + 缩略图）
- [x] 主页「最近的活动」区块
- [x] 活动申请表单 `/events/new`：标题、副标题、封面上传、Markdown 详情、五时间点、比赛类型、赛制、邀请赛名单
- [x] 活动审核页 `/admin/reviews`：待审队列、通过 / 驳回
- [x] 活动会场页的「申请删除」完整回归（2026-12-20 用 SQL 事务走完「主催提申请 → 管理员 `approve_event_request` 通过 → 活动 `review_status` 变 `removed`、申请变 `approved`、写入 1 条审计」，已回滚）
- [x] 作品详情页 `/works/:id`（1:1 封面居左 + 标题/元信息居右、简介；下方独立操作行「返回会场 / 下载（体积）」；再下方评论区）
- [x] 评论区（读取 + 发表，走后端 `comments` 表与 RLS）：列表带头像/昵称/时间，发表限已登录用户
- [x] 管理后台：`/admin` 控制台的评论管理页签（隐藏 / 取消隐藏 / 删除，FR-7.4），删除前弹站内确认弹窗
- [x] 长楼层折叠（FR-7.3）：单条留言超过 120 字折叠为「展开全文 / 收起」，评价列表默认只显示前 5 条，底部「展开其余 N 条评价 / 收起」
- [x] 详情页从 `maidata.txt` 解析元信息（曲目作者 / 谱面作者 / 难度 / BPM）—— `src/lib/maidata.ts`
- [x] 投稿不再手填标题，改用 maidata `&title`；详情页难度改为彩色数字框（majdata 风格），eyebrow 改为 Chart
- [x] 作品墙封面改 1:1、缩略图生成改 1:1（400×400 WebP）
- [x] 评价区：12 分制 6 颗星（可半星）四芒星 + 可选留言，一次提交一处显示（`save_work_review` RPC + comments 一人一条），评分期外锁定，「含作者评分」标注；分数按档位变色、榜单前三名金银铜底色
- [x] 排行榜页 `/events/:slug/leaderboard`：数据库聚合函数 `event_leaderboard`（匿名可读）、平均分/评分数/并列规则、无评分分组
- [x] 我的评分页 `/me/ratings`（查看与修改自己给出的评分）
- [x] 投稿页 `/events/:slug/submit`：三件套选择、文件名/类型/UTF-8/总容量校验、缩略图生成、SHA-256 查重、失败回滚
- [x] 报名按钮与报名写入（`registrations`，受报名窗口 RLS 约束）
- [x] 投稿期内编辑自己的作品（`/works/:id/edit`，按件替换文件重新校验、PUT 覆盖对象）
- [x] 投稿期内删除自己的作品（`deleteWorkSubmission()`：先删 `works` 行再清理三件套与缩略图；入口已收进「修改作品」页 `/works/:id/edit`，走站内确认弹窗）
- [x] 作品墙分页与排序切换（`event_work_wall` RPC 见 `db/migrations/0014_work_wall.sql`；会场页「最新投稿 / 评分最高」切换 + 「加载更多（还剩 N 件）」+ 卡片平均分角标，每页 24 件）
- [x] 主页「往届赛果」入口：最近 3 届已结束活动（作品数 + 冠军作品与均分 + 看榜单 / 回会场），并去掉过期的「会场正在搭建中」面板（主页的「我要投稿」行动号召框已于 v1.3 UI 调整中移除）
- [x] 存储用量与出网监控 + R2 切换预案（阈值见 REQUIREMENTS 12.8）—— 占用侧由云函数 `works-audit` 每周巡检（见下）并写 `storage_audits`；出网量仍在云开发控制台用量页看；R2 仅作极端流量备选（11.3）
- [x] 管理后台（`/admin` 七页签：活动审核 / 作品管理 / 评论管理 / 角色管理 / 结果导出 / 审计日志 / 存储巡检；下架、删除并清理文件、角色授予、审计留痕，见 `db/migrations/0013_admin_console.sql`；巡检见 `0016_storage_audit.sql`）
- [x] 删除类操作统一站内确认弹窗（`ConfirmDialog.vue`，见 NFR-A.6）
- [x] 按 v1.2 更新 Mermaid 图（E-R 图去掉 `link_domains`；投稿时序图与投稿表单图改为三件套）
- [x] ESLint + Prettier 配置（`eslint.config.js`、`.prettierrc.json`，`npm run lint` / `npm run format:check`）
- [x] CI：GitHub Actions 自动跑 `lint`、`format:check`、`typecheck` 与 `build`（`.github/workflows/ci.yml`）
- [x] 云函数 + 定时任务：`works-audit`（SCF / Nodejs20.19，定时触发器 `weekly-audit` 每周一 03:00）—— 对比 `works` 桶与 `works` 表路径、清理超过 24h 宽限期的无主对象、报告缺失对象、统计总占用并在超阈值时告警，结果写 `storage_audits`（REQUIREMENTS 10.6、12.8；源码 `cloudfunctions/works-audit/`）
- [x] 往届归档页 `/archive`：所有已结束活动按结束时间倒序（举办期间 / 作品数 / 冠军作品与均分 / 看榜单 / 回会场）；主页「往届赛果」与 `/events` 已结束分区都链到它
- [x] 邮件通知 —— **已按需求方要求从需求列表移除**（2026-12-20，REQUIREMENTS 6.9）；遗留的 `public.notifications` 表与 `profiles.notify_email` 列已在控制台手工 DROP（2026-12-20，`pg_class` / `information_schema.columns` 均已查无）

### 3.1 上线相关（已全部完成，见下）与遗留项

- [x] 上线前用**真实 GitHub 登录态**把三身份回归清单在浏览器里再走一遍（2026-12-20 用 KuroLeaf 账号实测，记录见 REQUIREMENTS 12.4）
- [x] 主催直接编辑活动（`/events/:slug/edit` 保存即生效，`db/migrations/0017_event_direct_edit.sql`：`events_update_owner` + `trg_events_guard_owner_update`）；**该届有第一件投稿后 `competition_type` / `format` 锁定**（`trg_events_format_lock` + `event_work_count`），编辑页赛制卡片只读并提示。见 REQUIREMENTS FR-6.1.2、FR-6.1.2.1、17.17
- [x] M7 打磨：SEO 元信息（`src/lib/seo.ts`：每路由独立 title / description / OpenGraph / Twitter Card / canonical + `public/robots.txt`）、LCP（活动封面与主页背景预加载 `preloadImage`、作品封面 `fetchpriority="high"`）、深浅主题逐页核对、`AbortSignal.timeout(3000)` 让 GitHub 头像兜底查询不再卡住登录初始化
- [x] 部署上线（GitHub Pages，免 ICP 备案）：`.github/workflows/deploy.yml` 在 push `main` 时构建并发布；`base: /` + 构建期复制 `404.html` 做深链回退（见 DEVELOPMENT 5.4）
- [x] 绑自有域名 `hdssibal.top`（免备案）：`public/CNAME`、`VITE_BASE=/`、api-proxy `ALLOWED_ORIGINS`、阿里云 DNS（apex 4 条 A + `www` CNAME）、Pages Custom domain + Enforce HTTPS、线上 OAuth App 回调都已完成。2026-12-20 实测：`https://hdssibal.top/` 200 且数据正常；深链 `/events/2026-test` 正常渲染（404 状态码）；`www` → 301 → apex；`http` → 301 → https；`robots.txt` 根路径 200；旧 `foliage-0x76.github.io/hdssibal/` → 301 → 新域名；线上 GitHub 登录（provider `github`）走通（回调 `https://hdssibal.top/`）
- [x] CORS 过渡方案：体验版加不了安全域名 → 新增云函数 `api-proxy`（`cloudfunctions/api-proxy/`）+ HTTP 网关路由（`…-1306999884.ap-shanghai.app.tcloudbase.com` 的 `/` → SCF api-proxy），前端构建注入 `VITE_API_PROXY`，`cloudbase.ts` 用 `registerEndPointWithKey` 改端点；本地预览已验通 rdb / storage / GitHub 登录全链路（2026-12-20）
- [x] 线上登录：GitHub OAuth App 回调改为 `https://foliage-0x76.github.io/hdssibal/`（用默认 `github` 身份源）；2026-12-20 实测线上用 KuroLeaf 走完 GitHub 授权 → 会话建立 → `/admin` 七页签（存储巡检 3 条真实记录）→ `/me`（站点管理员 + 5 件作品带修改/删除）→ 作品详情（曲目作者/难度/BPM 元信息、三件套经代理下载 200）
- [x] 本地 dev 登录：dev OAuth App（回调 `http://localhost:5173/`）的凭据已配进 CloudBase 额外身份源 `github-dev`（控制台加不了第二个 GitHub，走 `manageAppAuth addProvider`），`.env.local` 设了 `VITE_AUTH_PROVIDER=github-dev`；本地点登录已能跳到 GitHub 授权页（client_id 为 dev App、回调 localhost）
- [x] M8 试运行（2026-12-27）：60 件作品 / 400 用户 / 2,400 请求 0 失败，p95 181 ms；记录见 `docs/final-report/M8试运行记录.md`（测试数据已清理，基线复核一致）
- [x] 修复 DEF-01（`events` 开放读策略覆盖限定读策略）：`db/migrations/0018_events_read_policy.sql`（migration 20261227000002），匿名读 events 只剩 published

### 3.2 遗留项（**不阻断上线与验收**，2026-12-27 定稿时仍未做）

- [ ] ⚠️ `api-proxy` 单文件上限约 4 MB（SCF 6 MB 事件/返回 + base64）：现有作品都 < 1 MB；等出现 4 MB 以上的 mp3 时升级个人版、把 `hdssibal.top` 加进 CloudBase 安全来源，然后退役代理（删 workflow 的 `VITE_API_PROXY`、删网关路由与云函数）
- [ ] 写路径（投稿 / 评分写入）并发压测；压测脚本入库；`ratings (event_id, work_id)` 复合索引或榜单缓存（M8 只压了读路径）
- [ ] 12-27 的资源点增量到控制台核对一次（账单有延迟，12-27 当天读数尚未含 M8 压测）
- [ ] 单元测试套件入库（目前只有 `eventStatus` 纯函数 15 条用例，本地跑，覆盖率 100%）
- [ ] （可选，仅本地开发）首次用 `github-dev` 登录后核对 `profiles` 是否新建了一条（provider 不同 → 可能是新 uid、role=user），不是管理员的话在控制台设回 admin；另 `github-dev` 的 `AutoSignUpWithProviderUser` / `ReuseUserId` 是 API 默认值，按需在控制台调
