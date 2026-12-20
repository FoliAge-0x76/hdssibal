-- =============================================================================
-- 个人主页：个人介绍（bio）与主页背景图（banner_url）
-- 背景图沿用 covers 桶（公开读），新增一条只允许登录用户写 profile-banners/ 前缀的策略
-- =============================================================================

alter table public.profiles
  add column if not exists bio text,
  add column if not exists banner_url text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'profiles_bio_length') then
    alter table public.profiles
      add constraint profiles_bio_length check (bio is null or char_length(bio) <= 200);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'storage_objects_profile_banner_write'
  ) then
    create policy storage_objects_profile_banner_write on storage.objects
      for insert to authenticated
      with check (
        owner_id = auth.uid()
        and bucket_id = 'covers'
        and name like 'profile-banners/%'
      );
  end if;
end $$;