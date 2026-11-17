-- =============================================================================
-- 高清西八杯 —— M1 初始化：表结构 + 约束 + RLS
--
-- 适用：腾讯云 CloudBase（PG 模式，上海 / ap-shanghai）
-- 执行：控制台 SQL 编辑器整份粘贴，或让 Copilot Chat 通过 CloudBase MCP 执行
--
-- 约定：
--   - 业务表全部在 public schema；账号在 auth.users（平台管理，id 为 varchar(64)）
--   - 权限 = 表级 GRANT + 行级 RLS 两层，缺一层都会 403
--   - 时间窗判定一律用 now()，不信任前端传值
--   - 本脚本可重复执行（IF NOT EXISTS / DROP POLICY IF EXISTS / CREATE OR REPLACE）
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. profiles（用户档案）
--
-- 必须最先建：is_admin() 是 language sql，PostgreSQL 会在建函数时校验函数体，
-- 此时 profiles 表必须已存在，否则报 relation "public.profiles" does not exist。
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id           varchar(64) primary key,
  github_login text unique,
  display_name text not null,
  avatar_url   text,
  role         text not null default 'user' check (role in ('user', 'admin')),
  notify_email boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 2. 辅助函数与触发器
-- -----------------------------------------------------------------------------

-- 当前用户是否管理员。security definer 避免 RLS 递归。
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select p.role = 'admin' from public.profiles p where p.id = auth.uid()),
    false
  );
$$;

-- 防止普通用户把自己改成管理员
create or replace function public.guard_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role and not public.is_admin() then
    raise exception '只有管理员可以修改角色';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_guard_role on public.profiles;
create trigger trg_profiles_guard_role
  before update on public.profiles
  for each row execute function public.guard_profile_role();

-- -----------------------------------------------------------------------------
-- 3. events（活动 / 届次）
-- -----------------------------------------------------------------------------
create table if not exists public.events (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique,
  title            text not null,
  summary          text,
  cover_path       text,
  rules_md         text,
  signup_opens_at  timestamptz not null,
  submit_opens_at  timestamptz not null,
  signup_closes_at timestamptz not null,
  submit_closes_at timestamptz not null,
  rating_closes_at timestamptz not null,
  created_by       varchar(64) references public.profiles(id),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint events_window_order check (
    signup_opens_at <= submit_opens_at
    and submit_opens_at <= signup_closes_at
    and signup_closes_at <= submit_closes_at
    and submit_closes_at <= rating_closes_at
  )
);

create index if not exists idx_events_submit_closes on public.events (submit_closes_at desc);
create index if not exists idx_events_rating_closes on public.events (rating_closes_at desc);

-- -----------------------------------------------------------------------------
-- 4. registrations（报名）
-- -----------------------------------------------------------------------------
create table if not exists public.registrations (
  event_id   uuid not null references public.events(id) on delete cascade,
  user_id    varchar(64) not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create index if not exists idx_registrations_user on public.registrations (user_id);

-- -----------------------------------------------------------------------------
-- 5. works（作品）—— 三件套由云存储承载，这里只存路径与体积
-- -----------------------------------------------------------------------------
create table if not exists public.works (
  id             uuid primary key default gen_random_uuid(),
  event_id       uuid not null references public.events(id) on delete cascade,
  user_id        varchar(64) not null references public.profiles(id) on delete cascade,
  title          text not null check (char_length(title) between 2 and 60),
  author_display text not null,
  track_path     text not null,
  track_bytes    integer not null check (track_bytes > 0),
  track_sha256   text not null,
  chart_path     text not null,
  chart_bytes    integer not null check (chart_bytes > 0),
  bg_path        text not null,
  bg_bytes       integer not null check (bg_bytes > 0),
  bg_mime        text not null check (bg_mime in ('image/png', 'image/jpeg')),
  thumb_path     text,
  total_bytes    integer not null check (total_bytes between 1 and 10485760),
  description    text check (description is null or char_length(description) <= 300),
  status         text not null default 'published' check (status in ('published', 'hidden', 'removed')),
  removed_reason text,
  terms_version  text not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint works_total_matches_parts check (total_bytes = track_bytes + chart_bytes + bg_bytes),
  constraint works_track_sha_unique unique (event_id, track_sha256)
);

create index if not exists idx_works_event_status_created
  on public.works (event_id, status, created_at desc);
create index if not exists idx_works_user on public.works (user_id);

-- -----------------------------------------------------------------------------
-- 6. ratings（评分）
-- -----------------------------------------------------------------------------
create table if not exists public.ratings (
  id         uuid primary key default gen_random_uuid(),
  event_id   uuid not null references public.events(id) on delete cascade,
  work_id    uuid not null references public.works(id) on delete cascade,
  user_id    varchar(64) not null references public.profiles(id) on delete cascade,
  score      smallint not null check (score between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint ratings_one_per_user_work unique (work_id, user_id)
);

create index if not exists idx_ratings_event on public.ratings (event_id);
create index if not exists idx_ratings_work on public.ratings (work_id);

-- -----------------------------------------------------------------------------
-- 7. comments（评论）
-- -----------------------------------------------------------------------------
create table if not exists public.comments (
  id         uuid primary key default gen_random_uuid(),
  work_id    uuid not null references public.works(id) on delete cascade,
  user_id    varchar(64) not null references public.profiles(id) on delete cascade,
  body       text not null check (char_length(body) between 1 and 500),
  hidden     boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_comments_work_created on public.comments (work_id, created_at);

-- -----------------------------------------------------------------------------
-- 8. notifications（通知记录）
-- -----------------------------------------------------------------------------
create table if not exists public.notifications (
  id                  uuid primary key default gen_random_uuid(),
  user_id             varchar(64) not null references public.profiles(id) on delete cascade,
  type                text not null check (type in ('submit_ok', 'deadline_reminder', 'result_published')),
  event_id            uuid references public.events(id) on delete set null,
  work_id             uuid references public.works(id) on delete set null,
  status              text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  provider_message_id text,
  created_at          timestamptz not null default now(),
  sent_at             timestamptz
);

create index if not exists idx_notifications_user_created
  on public.notifications (user_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 9. audit_logs（审计日志）
-- -----------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id          uuid primary key default gen_random_uuid(),
  actor_id    varchar(64) references public.profiles(id),
  action      text not null,
  target_type text,
  target_id   text,
  details     jsonb,
  reason      text,
  created_at  timestamptz not null default now()
);

create index if not exists idx_audit_created on public.audit_logs (created_at desc);

-- =============================================================================
-- 10. 表级 GRANT（第一层）
-- =============================================================================
grant usage on schema public to anon, authenticated;

grant select on public.profiles to anon, authenticated;
grant insert, update on public.profiles to authenticated;

grant select on public.events to anon, authenticated;
grant insert, update, delete on public.events to authenticated;

grant select on public.registrations to authenticated;
grant insert, delete on public.registrations to authenticated;

grant select on public.works to anon, authenticated;
grant insert, update, delete on public.works to authenticated;

grant select on public.ratings to authenticated;
grant insert, update, delete on public.ratings to authenticated;

grant select on public.comments to authenticated;
grant insert, update, delete on public.comments to authenticated;

grant select on public.notifications to authenticated;

grant select on public.audit_logs to authenticated;
grant insert on public.audit_logs to authenticated;

-- =============================================================================
-- 11. 行级 RLS（第二层）
-- =============================================================================
alter table public.profiles      enable row level security;
alter table public.events        enable row level security;
alter table public.registrations enable row level security;
alter table public.works         enable row level security;
alter table public.ratings       enable row level security;
alter table public.comments      enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs    enable row level security;

-- ---------------------------------------------------------------- profiles
drop policy if exists profiles_select_all on public.profiles;
create policy profiles_select_all on public.profiles
  for select to anon, authenticated using (true);

drop policy if exists profiles_insert_self on public.profiles;
create policy profiles_insert_self on public.profiles
  for insert to authenticated with check (id = auth.uid());

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists profiles_admin_all on public.profiles;
create policy profiles_admin_all on public.profiles
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ------------------------------------------------------------------ events
drop policy if exists events_select_all on public.events;
create policy events_select_all on public.events
  for select to anon, authenticated using (true);

drop policy if exists events_admin_write on public.events;
create policy events_admin_write on public.events
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ----------------------------------------------------------- registrations
drop policy if exists registrations_select_own_or_admin on public.registrations;
create policy registrations_select_own_or_admin on public.registrations
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists registrations_insert_self_in_window on public.registrations;
create policy registrations_insert_self_in_window on public.registrations
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.events e
      where e.id = registrations.event_id
        and now() >= e.signup_opens_at
        and now() < e.signup_closes_at
    )
  );

drop policy if exists registrations_admin_delete on public.registrations;
create policy registrations_admin_delete on public.registrations
  for delete to authenticated using (public.is_admin());

-- ------------------------------------------------------------------- works
-- 作品墙对访客开放：所有人都能看到已上架作品
drop policy if exists works_select_published on public.works;
create policy works_select_published on public.works
  for select to anon, authenticated
  using (status = 'published');

-- 作者能看到自己被下架的作品，管理员看全部
drop policy if exists works_select_own on public.works;
create policy works_select_own on public.works
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists works_insert_by_registered on public.works;
create policy works_insert_by_registered on public.works
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'published'
    and exists (
      select 1 from public.events e
      where e.id = works.event_id
        and now() >= e.submit_opens_at
        and now() < e.submit_closes_at
    )
    and exists (
      select 1 from public.registrations r
      where r.event_id = works.event_id and r.user_id = auth.uid()
    )
  );

-- 投稿截止前本人可改，截止后完全锁定；管理员不受限
drop policy if exists works_update_own_before_close on public.works;
create policy works_update_own_before_close on public.works
  for update to authenticated
  using (
    public.is_admin()
    or (
      user_id = auth.uid()
      and exists (
        select 1 from public.events e
        where e.id = works.event_id and now() < e.submit_closes_at
      )
    )
  )
  with check (
    public.is_admin()
    or (
      user_id = auth.uid()
      and status = 'published'
      and exists (
        select 1 from public.events e
        where e.id = works.event_id and now() < e.submit_closes_at
      )
    )
  );

drop policy if exists works_delete_own_before_close on public.works;
create policy works_delete_own_before_close on public.works
  for delete to authenticated
  using (
    public.is_admin()
    or (
      user_id = auth.uid()
      and exists (
        select 1 from public.events e
        where e.id = works.event_id and now() < e.submit_closes_at
      )
    )
  );

-- ----------------------------------------------------------------- ratings
drop policy if exists ratings_select_authenticated on public.ratings;
create policy ratings_select_authenticated on public.ratings
  for select to authenticated using (true);

drop policy if exists ratings_insert_in_window on public.ratings;
create policy ratings_insert_in_window on public.ratings
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.events e
      where e.id = ratings.event_id
        and now() >= e.submit_opens_at
        and now() < e.rating_closes_at
    )
    and exists (
      select 1 from public.works w
      where w.id = ratings.work_id
        and w.event_id = ratings.event_id
        and w.status = 'published'
    )
  );

drop policy if exists ratings_update_own_in_window on public.ratings;
create policy ratings_update_own_in_window on public.ratings
  for update to authenticated
  using (
    user_id = auth.uid()
    and exists (
      select 1 from public.events e
      where e.id = ratings.event_id and now() < e.rating_closes_at
    )
  )
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.events e
      where e.id = ratings.event_id and now() < e.rating_closes_at
    )
  );

drop policy if exists ratings_delete_own_in_window on public.ratings;
create policy ratings_delete_own_in_window on public.ratings
  for delete to authenticated
  using (
    user_id = auth.uid()
    and exists (
      select 1 from public.events e
      where e.id = ratings.event_id and now() < e.rating_closes_at
    )
  );

-- ---------------------------------------------------------------- comments
drop policy if exists comments_select_visible on public.comments;
create policy comments_select_visible on public.comments
  for select to authenticated using (not hidden or public.is_admin());

drop policy if exists comments_insert_own on public.comments;
create policy comments_insert_own on public.comments
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.works w
      where w.id = comments.work_id and w.status = 'published'
    )
  );

drop policy if exists comments_admin_moderate on public.comments;
create policy comments_admin_moderate on public.comments
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists comments_delete_own_or_admin on public.comments;
create policy comments_delete_own_or_admin on public.comments
  for delete to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- ----------------------------------------------------------- notifications
drop policy if exists notifications_select_own_or_admin on public.notifications;
create policy notifications_select_own_or_admin on public.notifications
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- -------------------------------------------------------------- audit_logs
drop policy if exists audit_logs_select_admin on public.audit_logs;
create policy audit_logs_select_admin on public.audit_logs
  for select to authenticated using (public.is_admin());

drop policy if exists audit_logs_insert_admin on public.audit_logs;
create policy audit_logs_insert_admin on public.audit_logs
  for insert to authenticated with check (public.is_admin());
