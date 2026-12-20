-- 0003_event_requests.sql
-- 活动申请与审核流：events 扩列（副标题 / 封面 / 赛事类型 / 赛制 / 邀请赛 / 主催 / 审核状态）、
-- event_requests 表与 RLS、活动列表读策略、approve_event_request / reject_event_request 两个审核 RPC。
--
-- 说明：本文件早先只存在于 CloudBase 远端迁移历史（version 20261117000003 · name event_requests），
-- 2026-12-20 用 managePgDatabase action=migrationDetail 取回后原样补进仓库，保证迁移历史与仓库一致。
-- 注意：其中 approve_event_request 当时返回 uuid，后在 0005_approve_event_request_void.sql 里改为返回 void
-- （@cloudbase/js-sdk 的 rdb().rpc() 解析裸标量会报错），以 0005 为准。
alter table public.events
  add column if not exists subtitle          text,
  add column if not exists cover_url         text,
  add column if not exists competition_type  text not null default 'chart_creation',
  add column if not exists format            text not null default 'solo_normal',
  add column if not exists is_invitational   boolean not null default false,
  add column if not exists invite_accounts   text[] not null default '{}',
  add column if not exists owner_id          varchar(64) references public.profiles(id),
  add column if not exists review_status     text not null default 'published';
alter table public.events drop constraint if exists events_competition_type_check;
alter table public.events
  add constraint events_competition_type_check check (competition_type in ('chart_creation'));
alter table public.events drop constraint if exists events_format_check;
alter table public.events
  add constraint events_format_check check (format in ('solo_normal', 'solo_no_name', 'team'));
alter table public.events drop constraint if exists events_review_status_check;
alter table public.events
  add constraint events_review_status_check
  check (review_status in ('pending', 'published', 'rejected', 'removed'));
create index if not exists idx_events_review_status on public.events (review_status);
create index if not exists idx_events_owner on public.events (owner_id);
create table if not exists public.event_requests (
  id              uuid primary key default gen_random_uuid(),
  kind            text not null check (kind in ('create', 'update', 'delete')),
  target_event_id uuid references public.events(id) on delete cascade,
  requester_id    varchar(64) not null references public.profiles(id),
  payload         jsonb not null default '{}'::jsonb,
  status          text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_by     varchar(64) references public.profiles(id),
  reviewed_at     timestamptz,
  review_note     text,
  created_at      timestamptz not null default now()
);
create index if not exists idx_event_requests_status_created
  on public.event_requests (status, created_at desc);
create index if not exists idx_event_requests_requester
  on public.event_requests (requester_id, created_at desc);
create unique index if not exists uq_event_requests_pending
  on public.event_requests (requester_id, kind, coalesce(target_event_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where status = 'pending';
grant select, insert on public.event_requests to authenticated;
alter table public.event_requests enable row level security;
drop policy if exists event_requests_select_own_or_admin on public.event_requests;
create policy event_requests_select_own_or_admin on public.event_requests
  for select to authenticated
  using (requester_id = auth.uid() or public.is_admin());
drop policy if exists event_requests_insert_own_pending on public.event_requests;
create policy event_requests_insert_own_pending on public.event_requests
  for insert to authenticated
  with check (requester_id = auth.uid() and status = 'pending');
drop policy if exists events_select_published on public.events;
drop policy if exists events_select_public_or_own on public.events;
create policy events_select_public_or_own on public.events
  for select to anon, authenticated
  using (
    review_status = 'published'
    or owner_id = auth.uid()
    or public.is_admin()
  );
drop policy if exists events_admin_write on public.events;
create policy events_admin_write on public.events
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());
drop policy if exists registrations_select_own_or_admin on public.registrations;
drop policy if exists registrations_select_all on public.registrations;
create policy registrations_select_all on public.registrations
  for select to anon, authenticated using (true);
create or replace function public.next_event_slug(p_base text)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  base text := coalesce(nullif(trim(p_base), ''), 'event');
  candidate text := base;
  n int := 1;
begin
  while exists (select 1 from public.events e where e.slug = candidate) loop
    n := n + 1;
    candidate := base || '-' || n::text;
  end loop;
  return candidate;
end;
$$;
create or replace function public.approve_event_request(p_request_id uuid, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  req public.event_requests;
  v_id uuid;
  v_slug text;
begin
  if not public.is_admin() then
    raise exception '???????????????';
  end if;

  select * into req from public.event_requests where id = p_request_id for update;
  if not found then
    raise exception '?????';
  end if;
  if req.status <> 'pending' then
    raise exception '???????';
  end if;

  if req.kind = 'create' then
    v_slug := public.next_event_slug(coalesce(req.payload->>'slug', 'event'));

    insert into public.events (
      slug, title, subtitle, summary, cover_url, rules_md,
      signup_opens_at, submit_opens_at, signup_closes_at, submit_closes_at, rating_closes_at,
      competition_type, format, is_invitational, invite_accounts,
      owner_id, created_by, review_status
    ) values (
      v_slug,
      req.payload->>'title',
      nullif(req.payload->>'subtitle', ''),
      nullif(req.payload->>'summary', ''),
      nullif(req.payload->>'cover_url', ''),
      nullif(req.payload->>'rules_md', ''),
      (req.payload->>'signup_opens_at')::timestamptz,
      (req.payload->>'submit_opens_at')::timestamptz,
      (req.payload->>'signup_closes_at')::timestamptz,
      (req.payload->>'submit_closes_at')::timestamptz,
      (req.payload->>'rating_closes_at')::timestamptz,
      coalesce(req.payload->>'competition_type', 'chart_creation'),
      coalesce(req.payload->>'format', 'solo_normal'),
      coalesce((req.payload->>'is_invitational')::boolean, false),
      coalesce(
        (select array_agg(value) from jsonb_array_elements_text(coalesce(req.payload->'invite_accounts', '[]'::jsonb)) as value),
        '{}'::text[]
      ),
      req.requester_id,
      auth.uid(),
      'published'
    )
    returning id into v_id;

  elsif req.kind = 'update' then
    if req.target_event_id is null then
      raise exception '??????';
    end if;

    update public.events set
      title            = coalesce(req.payload->>'title', title),
      subtitle         = nullif(req.payload->>'subtitle', ''),
      summary          = nullif(req.payload->>'summary', ''),
      cover_url        = nullif(req.payload->>'cover_url', ''),
      rules_md         = nullif(req.payload->>'rules_md', ''),
      signup_opens_at  = coalesce((req.payload->>'signup_opens_at')::timestamptz, signup_opens_at),
      submit_opens_at  = coalesce((req.payload->>'submit_opens_at')::timestamptz, submit_opens_at),
      signup_closes_at = coalesce((req.payload->>'signup_closes_at')::timestamptz, signup_closes_at),
      submit_closes_at = coalesce((req.payload->>'submit_closes_at')::timestamptz, submit_closes_at),
      rating_closes_at = coalesce((req.payload->>'rating_closes_at')::timestamptz, rating_closes_at),
      competition_type = coalesce(req.payload->>'competition_type', competition_type),
      format           = coalesce(req.payload->>'format', format),
      is_invitational  = coalesce((req.payload->>'is_invitational')::boolean, is_invitational),
      invite_accounts  = coalesce(
        (select array_agg(value) from jsonb_array_elements_text(coalesce(req.payload->'invite_accounts', '[]'::jsonb)) as value),
        invite_accounts
      ),
      updated_at       = now()
    where id = req.target_event_id
    returning id into v_id;

  elsif req.kind = 'delete' then
    update public.events
      set review_status = 'removed', updated_at = now()
      where id = req.target_event_id
      returning id into v_id;
  end if;

  update public.event_requests
    set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note
    where id = p_request_id;

  insert into public.audit_logs (actor_id, action, target_type, target_id, details, reason)
  values (auth.uid(), 'approve_event_request', 'event_request', p_request_id::text, to_jsonb(req), p_note);

  return v_id;
end;
$$;
create or replace function public.reject_event_request(p_request_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  req public.event_requests;
begin
  if not public.is_admin() then
    raise exception '???????????????';
  end if;

  select * into req from public.event_requests where id = p_request_id for update;
  if not found then
    raise exception '?????';
  end if;
  if req.status <> 'pending' then
    raise exception '???????';
  end if;

  update public.event_requests
    set status = 'rejected', reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note
    where id = p_request_id;

  insert into public.audit_logs (actor_id, action, target_type, target_id, details, reason)
  values (auth.uid(), 'reject_event_request', 'event_request', p_request_id::text, to_jsonb(req), p_note);
end;
$$;
grant execute on function public.approve_event_request(uuid, text) to authenticated;
grant execute on function public.reject_event_request(uuid, text) to authenticated;
grant execute on function public.next_event_slug(text) to authenticated;
