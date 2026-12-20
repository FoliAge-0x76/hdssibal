-- =============================================================================
-- 存储巡检记录表 public.storage_audits
--   - 由云函数 works-audit（定时触发器，每周一 03:00）写入，控制台「存储巡检」页签读取
--   - RLS：只有管理员能读；写入走 service_role（API Key 绕过 RLS）
--   - 见 REQUIREMENTS 10.6 / 12.8
--
-- 附：邮件通知需求已移除（REQUIREMENTS 6.8 已删），原 schema 已在控制台手工清理（2026-12-20 执行，
-- 因为当时 MCP 客户端会拦下删表/删列；以下两句已执行完毕，仅作记录，不要重复放进迁移历史）：
--
--   drop table if exists public.notifications;
--   alter table public.profiles drop column if exists notify_email;
--
-- 两条都是空对象（notifications 从未写入），执行前无需备份。
-- =============================================================================

create table if not exists public.storage_audits (
  id              uuid primary key default gen_random_uuid(),
  ran_at          timestamptz not null default now(),
  bucket          text not null default 'works',
  object_count    integer not null check (object_count >= 0),
  total_bytes     bigint  not null check (total_bytes >= 0),
  tracked_count   integer not null check (tracked_count >= 0),
  orphan_count    integer not null check (orphan_count >= 0),
  orphan_bytes    bigint  not null check (orphan_bytes >= 0),
  orphan_deleted  integer not null default 0 check (orphan_deleted >= 0),
  missing_count   integer not null check (missing_count >= 0),
  over_threshold  boolean not null default false,
  detail          jsonb   not null default '{}'::jsonb
);

create index if not exists idx_storage_audits_ran_at
  on public.storage_audits (ran_at desc);

grant select on public.storage_audits to authenticated;
alter table public.storage_audits enable row level security;

create policy storage_audits_select_admin on public.storage_audits
  for select to authenticated using (public.is_admin());
