# TODO

> 待办清单。**详细缺口**见 [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) 第 8 节，里程碑见 [`docs/REQUIREMENTS.md`](docs/REQUIREMENTS.md) 第 13 章。
> 约定：完成一项就把 `[ ]` 改成 `[x]`，并在同一个 PR 里更新上面两份文档。

---

## 0. 前置：装齐本机工具链（Windows）

项目已统一到 **Node 26**（`.nvmrc` = `26`，`package.json` 的 `engines` = `>=26`）。
Git / Node / VS Code 的安装命令与验证步骤见 [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) 第 3 章。

- [ ] `git --version`、`node -v`（`v26.x`）、`npm -v` 三条均有输出
- [ ] 在仓库根执行一次 `npm install`（**不是 `npm ci`**，原因见下）
- [ ] 把更新后的 `package-lock.json` 一并提交

### 为什么这里必须用 `npm install`

`package.json` 已声明 `@supabase/supabase-js`，但 `package-lock.json` 尚未同步。此时直接跑 `npm ci` 会报「锁文件与 `package.json` 不一致」。首次 `npm install` 之后，所有人（含 CI）都能正常用 `npm ci`。

---

## 1. 类型检查并入构建

当前 `build` 只跑 `vite build`，类型错误不会挡住部署，等于没有强制力。

- [ ] 确认 `npm run typecheck` 通过
- [ ] 把 `package.json` 的 `build` 改为 `vue-tsc --noEmit && vite build`
- [ ] 同步更新 `docs/DEVELOPMENT.md` §5 与 §8 的措辞

**验收**：故意在任一 `.ts` 文件里写一个类型错误，`npm run build` 必须失败。

---

## 2. Supabase 客户端接入 + GitHub 登录闭环

这是让 M0 验收真正通过的最后一块。

### 2.1 客户端接入

- [ ] 新建 `src/lib/supabase.ts`，用 `createClient` 读取 `VITE_SUPABASE_URL` 与 `VITE_SUPABASE_ANON_KEY`
- [ ] 缺少变量时抛出**带明确提示**的错误，而不是静默得到 `undefined`
- [x] 环境变量类型已在 `src/env.d.ts` 中声明

### 2.2 登录闭环

- [ ] 新建 `src/stores/session.ts`（Pinia）：保存 session、监听 `onAuthStateChange`、提供 `signInWithGitHub` 与 `signOut`
- [ ] 在页头加入「使用 GitHub 登录 / 退出」按钮与用户头像
- [ ] Supabase 侧把 `http://localhost:5173` 加入重定向白名单（Authentication → URL Configuration）
- [ ] GitHub OAuth App 的回调地址填 Supabase 给出的地址（**不是**本站地址，见 REQUIREMENTS 10.2）
- [ ] 去掉 `docs/DEVELOPMENT.md` §5.1 验收清单里登录项的 ⏳ 标记

**验收**：能完成一次 GitHub 授权并回到站内；**刷新页面后仍保持登录态**；退出后回到未登录态。

**红线**：前端只允许出现 `VITE_SUPABASE_ANON_KEY`。`service_role` key 会绕过全部 RLS，一律不得进入前端产物或带 `VITE_` 前缀。

---

## 3. 之后（详见 DEVELOPMENT §8）

- [ ] 数据表结构与 RLS 策略（含 `link_domains` 种子清单与三身份回归）
- [ ] 活动 / 作品 / 评分页面与路由
- [ ] ESLint + Prettier 配置
- [ ] CI：自动跑 `typecheck` 与 `build`
