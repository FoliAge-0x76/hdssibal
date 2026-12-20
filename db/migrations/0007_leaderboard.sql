-- =============================================================================
-- 排行榜聚合函数（FR-5.4 ～ FR-5.9）
--
-- 为什么要函数：排行榜对**访客（anon）**开放，而 ratings 表的 SELECT 策略只给
-- authenticated —— 逐条评分含 user_id（谁给了几分），不该暴露给匿名访客。
-- 这里用一个 SECURITY DEFINER 的聚合函数，只吐出「每件作品的评分数 / 平均分 /
-- 是否含作者评分」，由数据库按榜单规则排好序（FR-5.5），读取时现算不预存（FR-5.9）。
-- =============================================================================

create or replace function public.event_leaderboard(p_event_id uuid)
returns table (
  work_id      uuid,
  rank_no      integer,
  rating_count integer,
  avg_score    numeric,
  has_author   boolean
)
language sql
stable
security definer
set search_path = public
as $$
  with agg as (
    select
      w.id                     as work_id,
      w.created_at             as created_at,
      count(r.id)              as rating_count,
      avg(r.score)             as avg_score,
      bool_or(r.user_id = w.user_id) as has_author
    from public.works w
    join public.ratings r on r.work_id = w.id
    where w.event_id = p_event_id
      and w.status = 'published'
    group by w.id, w.user_id, w.created_at
  )
  select
    a.work_id,
    (row_number() over (
      order by a.avg_score desc, a.rating_count desc, a.created_at asc
    ))::integer,
    a.rating_count::integer,
    round(a.avg_score, 2),
    a.has_author
  from agg a
$$;

revoke all on function public.event_leaderboard(uuid) from public;
grant execute on function public.event_leaderboard(uuid) to anon, authenticated;
