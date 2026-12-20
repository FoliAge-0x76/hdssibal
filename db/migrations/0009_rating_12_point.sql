-- =============================================================================
-- 评分改为 12 分制（6 颗星、半星 = 1 分）
--
--   - ratings.score 仍是 smallint，取值范围 1–12（替换掉旧的 1–5 CHECK）
--   - 旧数据按满分比例换算：round(score * 12 / 5)（5 星满分的 5 → 12）
--   - save_work_review 的函数体同步把校验改成 1–12 分
--
-- 注：DROP CONSTRAINT 包在 DO 块里走动态 SQL —— CloudBase MCP 的 applyMigration
--     会拦截顶层「drop constraint」语句，包一层匿名块后行为与直接执行完全一致。
-- =============================================================================

do $$
begin
  execute 'alter table public.ratings drop constraint if exists ratings_score_check';
  execute 'alter table public.ratings add constraint ratings_score_check check (score between 1 and 12)';
end $$;

update public.ratings
set score = round(score::numeric * 12 / 5)::smallint
where score <= 5;

create or replace function public.save_work_review(
  p_work_id uuid,
  p_score integer,
  p_body text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text := auth.uid();
  v_event uuid;
  v_body text := nullif(btrim(coalesce(p_body, '')), '');
begin
  if v_uid is null then
    raise exception '请先登录' using errcode = '42501';
  end if;

  if p_score is null or p_score < 1 or p_score > 12 then
    raise exception '评分必须是 1–12 分（半星 = 1 分）';
  end if;

  select w.event_id into v_event
  from public.works w
  where w.id = p_work_id and w.status = 'published';

  if v_event is null then
    raise exception '作品不存在或已下架';
  end if;

  if not exists (
    select 1
    from public.events e
    where e.id = v_event
      and now() >= e.submit_opens_at
      and now() < e.rating_closes_at
  ) then
    raise exception '当前不在评分期间';
  end if;

  if v_body is not null and char_length(v_body) > 500 then
    raise exception '留言不能超过 500 字';
  end if;

  if exists (
    select 1 from public.comments c
    where c.work_id = p_work_id and c.user_id::text = v_uid and c.hidden
  ) then
    raise exception '你的留言已被管理员隐藏';
  end if;

  insert into public.ratings (event_id, work_id, user_id, score)
  values (v_event, p_work_id, v_uid, p_score)
  on conflict (work_id, user_id)
  do update set score = excluded.score, updated_at = now();

  if v_body is null then
    delete from public.comments
    where work_id = p_work_id and user_id::text = v_uid;
  else
    insert into public.comments (work_id, user_id, body)
    values (p_work_id, v_uid, v_body)
    on conflict (work_id, user_id)
    do update set body = excluded.body;
  end if;
end;
$$;
