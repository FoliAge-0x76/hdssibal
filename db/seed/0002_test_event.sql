-- =============================================================================
-- 测试活动种子数据
--
-- 时间点全部相对 now() 生成，因此**任何时候执行都处于「报名 + 投稿 + 评分中」**：
--   ① 报名开始 = now - 7d
--   ② 投稿开始 = now - 6d
--   ③ 报名结束 = now + 8d
--   ④ 投稿截止 = now + 10d
--   ⑤ 评分截止 = now + 24d
--
-- 可重复执行：同 slug 会覆盖时间窗，不会产生重复活动。
-- =============================================================================

insert into public.events (
  slug, title, summary, rules_md,
  signup_opens_at, submit_opens_at, signup_closes_at, submit_closes_at, rating_closes_at
)
values (
  '2026-test',
  '2026 测试活动',
  '用来验证会场链路的测试届次：可报名、可投稿、可评分。正式活动上线前请勿对外宣传。',
  E'## 测试活动说明\n\n- 本活动仅用于功能验证，作品与评分随时可能被清空。\n- 投稿包必须包含 `track.mp3`、`maidata.txt`、`bg.png`（或 `bg.jpg`），合计不超过 10 MB。\n- 评分从 1 到 12 分（6 颗星、可评半星），评分截止后锁定。',
  now() - interval '7 days',
  now() - interval '6 days',
  now() + interval '8 days',
  now() + interval '10 days',
  now() + interval '24 days'
)
on conflict (slug) do update set
  title            = excluded.title,
  summary          = excluded.summary,
  rules_md         = excluded.rules_md,
  signup_opens_at  = excluded.signup_opens_at,
  submit_opens_at  = excluded.submit_opens_at,
  signup_closes_at = excluded.signup_closes_at,
  submit_closes_at = excluded.submit_closes_at,
  rating_closes_at = excluded.rating_closes_at,
  updated_at       = now();
