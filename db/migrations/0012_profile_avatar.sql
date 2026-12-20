-- =============================================================================
-- 头像上传：沿用 covers 桶（公开读），新增一条只允许登录用户写 profile-avatars/ 前缀的策略
-- =============================================================================

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname = 'storage_objects_profile_avatar_write'
  ) then
    create policy storage_objects_profile_avatar_write on storage.objects
      for insert to authenticated
      with check (
        owner_id = auth.uid()
        and bucket_id = 'covers'
        and name like 'profile-avatars/%'
      );
  end if;
end $$;