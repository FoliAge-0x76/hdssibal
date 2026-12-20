-- =============================================================================
-- 作品墙：分页 + 排序（REQUIREMENTS 5.3）
--
-- 为什么要函数：作品墙对访客（anon）开放，而 ratings 表的 SELECT 策略只给
-- authenticated —— 按平均分排序只能由数据库聚合。这里用 SECURITY DEFINER 函数
-- 只吐「每件作品的评分数 / 平均分」两个聚合值（与 event_leaderboard 同口径），
-- 不暴露任何一条具体评分。
--
-- 参数：
--   p_sort   'new'（投稿时间倒序，默认）| 'score'（平均分降序，未评分的排最后）
--   p_limit  每页条数（前端固定 24）
--   p_offset 跳过条数
--
-- 窗口计数 count(*) over () 在 ORDER BY / LIMIT 之前算好，一次查询同时给出总数，
-- 前端不必再发一次 count。翻到最后一页之后返回空集，total_count 也就跟着为 null。
-- =============================================================================

create or replace function public.event_work_wall(
  p_event_id uuid,
  p_sort     text default 'new',
  p_limit    integer default 24,
  p_offset   integer default 0
)
returns table (
  id             uuid,
  title          text,
  author_display text,
  thumb_path     text,
  bg_path        text,
  difficulties   jsonb,
  created_at     timestamptz,
  rating_count   integer,
  avg_score      numeric,
  total_count    integer
)
language sql
stable
security definer
set search_path = public
as $$
  with agg as (
    select
      w.id,
      w.title,
      w.author_display,
      w.thumb_path,
      w.bg_path,
      w.difficulties,
      w.created_at,
      count(r.id)::integer      as rating_count,
      round(avg(r.score), 2)    as avg_score
    from public.works w
    left join public.ratings r on r.work_id = w.id
    where w.event_id = p_event_id
      and w.status = 'published'
    group by w.id
  )
  select
    a.id,
    a.title,
    a.author_display,
    a.thumb_path,
    a.bg_path,
    a.difficulties,
    a.created_at,
    a.rating_count,
    a.avg_score,
    count(*) over ()::integer as total_count
  from agg a
  order by
    case when p_sort = 'score' then a.avg_score end desc nulls last,
    case when p_sort = 'score' then a.rating_count end desc,
    case when p_sort = 'score' then a.created_at end asc,
    case when p_sort <> 'score' then a.created_at end desc,
    a.id
  limit greatest(coalesce(p_limit, 24), 0)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

revoke all on function public.event_work_wall(uuid, text, integer, integer) from public;
grant execute on function public.event_work_wall(uuid, text, integer, integer) to anon, authenticated;
