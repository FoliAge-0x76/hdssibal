-- =============================================================================
-- 主催直接编辑活动 + 赛制锁定
--
--   1) `events_update_owner`：主催（owner_id = auth.uid()）可直接 UPDATE 自己的活动，
--      不再走「申请修改 → 管理员审核」（创建 / 删除仍走 event_requests）
--   2) `trg_events_guard_owner_update`：非管理员不能改 slug / owner_id / created_by /
--      review_status（这几项只有管理员能动）
--   3) `trg_events_format_lock`：活动一旦有至少一件投稿（works 里存在该 event_id 的行，
--      含已下架 / 已删除的行），competition_type 与 format 就被锁定 —— 管理员同样受限，
--      免得赛事进行中改赛制影响公平
--   4) `event_work_count(uuid)`：返回该届投稿总数（SECURITY DEFINER，主催也能拿到真实数量，
--      不依赖 works 的 RLS）
--
-- 见 REQUIREMENTS FR-6.1.2、FR-6.1.5、8.9
-- =============================================================================

create policy events_update_owner on public.events
  for update to authenticated
  using ((owner_id)::text = auth.uid())
  with check ((owner_id)::text = auth.uid());

create or replace function public.guard_event_owner_update() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if public.is_admin() then
    return new;
  end if;

  if new.slug is distinct from old.slug
     or new.owner_id is distinct from old.owner_id
     or new.created_by is distinct from old.created_by
     or new.review_status is distinct from old.review_status then
    raise exception '主催只能修改活动内容，不能改活动归属、slug 或审核状态';
  end if;

  return new;
end;
$$;

create trigger trg_events_guard_owner_update
  before update on public.events
  for each row execute function public.guard_event_owner_update();

create or replace function public.guard_event_format_lock() returns trigger
  language plpgsql security definer set search_path = public as $$
begin
  if (new.competition_type is distinct from old.competition_type
      or new.format is distinct from old.format)
     and exists (select 1 from public.works w where w.event_id = old.id) then
    raise exception '该活动已收到投稿，比赛类型与赛制不能再修改';
  end if;

  return new;
end;
$$;

create trigger trg_events_format_lock
  before update on public.events
  for each row execute function public.guard_event_format_lock();

create or replace function public.event_work_count(p_event_id uuid) returns integer
  language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.works where event_id = p_event_id;
$$;

grant execute on function public.event_work_count(uuid) to anon, authenticated;
