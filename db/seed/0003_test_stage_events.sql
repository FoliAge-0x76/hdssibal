-- =============================================================================
-- 时间点 / 归档 回归测试用的活动种子
--
-- 七届活动的 slug 都以 test- 开头，方便一键清理：
--   delete from public.events where slug like 'test-%';
-- 每个时间点都相对 now() 生成，任何时候重新执行都会把窗口重置到「当前时刻」。
--
--   test-upcoming      即将开始（3 天后开放报名，团队战 + 邀请赛）
--   test-signup        报名中，但投稿明天才开始
--   test-submit        投稿中（报名已截止 2 天）
--   test-rating        评分中（投稿昨天截止）
--   test-ended-recent  已结束（评分截止 5 天前，归档分组第一）
--   test-ended-old     已结束（评分截止 80 天前，归档分组第二，主催 KuroLeaf）
--   test-live-flow     12 分钟内从「即将开始」一路走到「已结束」，用来看状态实时切换
-- =============================================================================

insert into public.events
  (slug, title, subtitle, rules_md, signup_opens_at, submit_opens_at, signup_closes_at, submit_closes_at, rating_closes_at, competition_type, format, is_invitational, invite_accounts, owner_id, review_status)
values
  ('test-upcoming', '测试·即将开始', '报名尚未开放，验证「即将开始」状态与倒计时',
   E'## 这个活动用来测什么\n\n- 阶段：**即将开始**\n- 活动页徽章「即将开始」，大倒计时指向「报名开始」\n- 报名 / 投稿按钮都是禁用态\n- 时间轴第一个节点「报名开始」高亮，其余待办\n- 活动卡片倒计时文案：距离报名开始\n- 赛制是团队战 + 邀请赛，顺带验证赛制徽章与受邀选手 UID 展示',
   now() + interval '3 days', now() + interval '4 days', now() + interval '10 days', now() + interval '11 days', now() + interval '20 days',
   'chart_creation', 'team', true, array['2122542847910481920'], null, 'published'),

  ('test-signup', '测试·报名中（投稿未开始）', '报名已开放但投稿还没开始，验证报名期内的按钮与提示',
   E'## 这个活动用来测什么\n\n- 阶段：**报名中**，但「投稿开始」还在明天\n- 活动页徽章「报名中」，大倒计时指向「报名结束」\n- 已登录未报名：按钮是「报名」；已报名：按钮是禁用的「投稿」（`canSubmit=false`）\n- 时间轴「报名开始」已完成，「投稿开始」高亮\n- 活动卡片倒计时文案：距离报名结束',
   now() - interval '1 day', now() + interval '1 day', now() + interval '3 days', now() + interval '4 days', now() + interval '6 days',
   'chart_creation', 'solo_no_name', false, '{}', null, 'published'),

  ('test-submit', '测试·投稿中', '报名已截止、投稿进行中，验证投稿期内的权限',
   E'## 这个活动用来测什么\n\n- 阶段：**投稿中**\n- 活动页徽章「投稿中」，大倒计时指向「投稿截止」\n- 报名通道关闭；已报名用户可投稿，作品详情页可出现「修改」按钮\n- 时间轴「报名开始」「投稿开始」「报名结束」已完成，「投稿截止」高亮\n- 活动卡片倒计时文案：距离投稿截止',
   now() - interval '10 days', now() - interval '9 days', now() - interval '2 days', now() + interval '5 days', now() + interval '7 days',
   'chart_creation', 'solo_normal', false, '{}', null, 'published'),

  ('test-rating', '测试·评分中', '投稿已截止、仅剩评分，验证评分期与作品锁定',
   E'## 这个活动用来测什么\n\n- 阶段：**评分中**\n- 活动页徽章「评分中」，大倒计时指向「评分截止」\n- 不能再报名、不能再投稿；作品详情页的「修改」按钮消失\n- 作品详情仍可评分 / 留言，评分截止后统一锁定\n- 活动卡片倒计时文案：距离评分截止',
   now() - interval '30 days', now() - interval '29 days', now() - interval '20 days', now() - interval '24 hours', now() + interval '2 days',
   'chart_creation', 'solo_normal', false, '{}', null, 'published'),

  ('test-ended-recent', '测试·已结束（最近一届）', '刚结束的活动，验证「已结束」状态与归档排序',
   E'## 这个活动用来测什么\n\n- 阶段：**已结束**（评分截止在 5 天前）\n- 活动页徽章「已结束」，大倒计时位置显示「当前阶段 · 已结束」\n- 所有写操作关闭：报名 / 投稿 / 评分均不可用\n- 活动列表归入**已结束**分组，按评分截止时间倒序排在第一\n- 活动卡片不再显示倒计时',
   now() - interval '40 days', now() - interval '39 days', now() - interval '30 days', now() - interval '25 days', now() - interval '5 days',
   'chart_creation', 'solo_normal', false, '{}', null, 'published'),

  ('test-ended-old', '测试·已结束（往届归档）', '更早结束的一届，验证已结束分组内的按时间倒序',
   E'## 这个活动用来测什么\n\n- 阶段：**已结束**（评分截止在 80 天前）\n- 用来验证「已结束」分组里按评分截止时间倒序：这一届排在最近一届的后面\n- 同时验证主催视角：该活动归属 KuroLeaf，会展出「申请修改 / 申请删除」按钮',
   now() - interval '120 days', now() - interval '119 days', now() - interval '110 days', now() - interval '100 days', now() - interval '80 days',
   'chart_creation', 'solo_normal', false, '{}', '2122542847910481920', 'published'),

  ('test-live-flow', '测试·时间点流转（12 分钟走完全程）', '从「即将开始」自动推进到「已结束」，用来看状态随时间切换',
   E'## 这个活动用来测什么\n\n五个时间点都只差几分钟，页面每秒刷新 `now`，不需要手动改数据库：\n\n| 时间 | 阶段 |\n|---|---|\n| 0–2 分钟 | 即将开始 |\n| 2–4 分钟 | 报名中（投稿未开始） |\n| 4–6 分钟 | 报名中（可投稿） |\n| 6–9 分钟 | 投稿中 |\n| 9–12 分钟 | 评分中 |\n| 12 分钟之后 | 已结束（自动进入归档分组） |',
   now() + interval '2 minutes', now() + interval '4 minutes', now() + interval '6 minutes', now() + interval '9 minutes', now() + interval '12 minutes',
   'chart_creation', 'solo_normal', false, '{}', null, 'published')
on conflict (slug) do update set
  title            = excluded.title,
  subtitle         = excluded.subtitle,
  rules_md         = excluded.rules_md,
  signup_opens_at  = excluded.signup_opens_at,
  submit_opens_at  = excluded.submit_opens_at,
  signup_closes_at = excluded.signup_closes_at,
  submit_closes_at = excluded.submit_closes_at,
  rating_closes_at = excluded.rating_closes_at,
  competition_type = excluded.competition_type,
  format           = excluded.format,
  is_invitational  = excluded.is_invitational,
  invite_accounts  = excluded.invite_accounts,
  owner_id         = excluded.owner_id,
  review_status    = excluded.review_status,
  updated_at       = now();