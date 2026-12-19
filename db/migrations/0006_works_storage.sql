-- =============================================================================
-- 投稿三件套：works bucket + 云存储 RLS + 发布校验触发器
--
-- 分工（REQUIREMENTS 8.9、17.12、17.13）：
--   - 三件套只允许登录用户读；匿名只能读列表缩略图 `{work_id}/thumb.webp`
--   - 上传路径形如 `{work_id}/track.mp3`。客户端在「已报名 + 投稿期内」的上传前置条件
--     下把文件放进 works 桶，上传完成后才插入 works 行（status = 'published'）；
--     任一步失败都会清掉已上传对象，不留孤儿文件
--   - 插入 works 行时由触发器复核：三件套真实存在，且体积 / MIME 与声明一致
--     （PG 模式下云存储元数据与业务表同库，可直接对账，构成「后端强校验」）
-- =============================================================================

-- 1. 私有 bucket：三件套 + 缩略图（10 MB/文件，限定 MIME）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'works',
  'works',
  false,
  10485760,
  array['audio/mpeg', 'text/plain', 'image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do nothing;

-- 2. storage 的 RLS：读
create policy storage_objects_works_read_auth on storage.objects
  for select to authenticated
  using (bucket_id = 'works');

create policy storage_objects_works_thumb_anon on storage.objects
  for select to anon
  using (bucket_id = 'works' and name like '%/thumb.webp');

-- 3. storage 的 RLS：写（仅本人、固定文件名、且正处在某个已报名活动的投稿期）
create policy storage_objects_works_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'works'
    and owner_id = auth.uid()
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/((track[.]mp3)|(maidata[.]txt)|(bg[.](png|jpg))|(thumb[.]webp))$'
    and exists (
      select 1
      from public.registrations r
      join public.events e on e.id = r.event_id
      where r.user_id::text = auth.uid()
        and now() >= e.submit_opens_at
        and now() < e.submit_closes_at
    )
  );

create policy storage_objects_works_update on storage.objects
  for update to authenticated
  using (bucket_id = 'works' and owner_id = auth.uid())
  with check (bucket_id = 'works' and owner_id = auth.uid());

create policy storage_objects_works_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'works' and (owner_id = auth.uid() or public.is_admin()));

create policy storage_buckets_works_read on storage.buckets
  for select to authenticated
  using (id = 'works');

-- 4. 发布校验：三件套必须真实存在于 storage.objects，且体积 / MIME 与 works 行一致。
create or replace function public.guard_works_files()
returns trigger
language plpgsql
security definer
set search_path = public, storage
as $$
declare
  matched integer;
begin
  if new.status <> 'published' then
    return new;
  end if;

  select count(*) into matched
  from storage.objects o
  where o.bucket_id = 'works'
    and o.name in (new.track_path, new.chart_path, new.bg_path);

  if matched <> 3 then
    raise exception '三件套尚未上传完整，无法发布作品';
  end if;

  select count(*) into matched
  from storage.objects o
  where o.bucket_id = 'works'
    and (
      (o.name = new.track_path
        and (o.metadata->>'size')::bigint = new.track_bytes
        and o.metadata->>'mimetype' = 'audio/mpeg')
      or (o.name = new.chart_path
        and (o.metadata->>'size')::bigint = new.chart_bytes
        and o.metadata->>'mimetype' = 'text/plain')
      or (o.name = new.bg_path
        and (o.metadata->>'size')::bigint = new.bg_bytes
        and o.metadata->>'mimetype' = new.bg_mime)
    );

  if matched <> 3 then
    raise exception '上传的文件大小或类型与声明不一致，请重新提交';
  end if;

  if new.total_bytes > 10485760 then
    raise exception '三件套合计超过 10 MB 上限';
  end if;

  return new;
end;
$$;

create trigger works_guard_files
  before insert or update on public.works
  for each row execute function public.guard_works_files();
