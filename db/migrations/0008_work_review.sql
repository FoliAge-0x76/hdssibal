-- =============================================================================
-- 评分与评论挂钩：一人一作品一条评价（星级 + 可选留言），一个事务同时保存
--
--   - comments 加 (work_id, user_id) 唯一约束，与 ratings 的唯一键一一对应
--   - 本人可以在评分截止前修改自己的评论（此前只有管理员能改）
--   - save_work_review(p_work_id, p_score, p_body)：
--       校验登录 / 作品已上架 / 处在评分期 / 留言长度 →
--       upsert ratings → 有留言就 upsert comments，没留言就清掉自己的留言
--     （SECURITY DEFINER：绕过 RLS 但把上面几条校验再显式做一遍）
-- =============================================================================

alter table public.comments
  add constraint comments_one_per_user_work unique (work_id, user_id);

create policy comments_update_own on public.comments
  for update to authenticated
  using (
    user_id::text = auth.uid()
    and exists (
      select 1
      from public.works w
      join public.events e on e.id = w.event_id
      where w.id = comments.work_id
        and w.status = 'published'
        and now() < e.rating_closes_at
    )
  )
  with check (
    user_id::text = auth.uid()
    and exists (
      select 1
      from public.works w
      join public.events e on e.id = w.event_id
      where w.id = comments.work_id
        and w.status = 'published'
        and now() < e.rating_closes_at
    )
  );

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

  if p_score is null or p_score < 1 or p_score > 5 then
    raise exception '评分必须是 1–5 星';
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

revoke all on function public.save_work_review(uuid, integer, text) from public;
grant execute on function public.save_work_review(uuid, integer, text) to authenticated;
