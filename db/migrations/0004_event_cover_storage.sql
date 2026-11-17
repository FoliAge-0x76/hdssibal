-- 活动封面存储：PG 模式云存储的 bucket 与 RLS。
--
-- 背景：PG 模式下云存储的元数据在 storage.buckets / storage.objects 两张表里，
-- 权限模型与业务表不同 —— 表级 GRANT 已由平台放开，**唯一闸门是 RLS**。
-- 平台默认不建任何 policy，因此不写这段 SQL 时上传/读取一律 403。
--
-- 对应前端：src/lib/storage.ts（VITE_CLOUDBASE_PGSTORE_BUCKET=covers）

-- 封面桶：公开读、单文件 ≤ 2 MB、仅图片
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('covers', 'covers', true, 2097152, ARRAY['image/png', 'image/jpeg', 'image/webp'])
ON CONFLICT (id) DO NOTHING;

-- bucket 元数据可读（SDK 的 from() / 控制台列表需要）
CREATE POLICY storage_buckets_public_read ON storage.buckets
  FOR SELECT TO anon, authenticated
  USING (public IS TRUE);

-- 公开桶里的对象对匿名访客可读（活动封面要能直接显示在列表卡片上）
CREATE POLICY storage_objects_public_read ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1 FROM storage.buckets b
      WHERE b.id = storage.objects.bucket_id AND b.public IS TRUE
    )
  );

-- 登录用户只能往公开桶的 event-covers/ 前缀下上传，且 owner_id 由服务端注入为本人
CREATE POLICY storage_objects_authed_write ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    owner_id = auth.uid()
    AND name LIKE 'event-covers/%'
    AND EXISTS (
      SELECT 1 FROM storage.buckets b
      WHERE b.id = storage.objects.bucket_id AND b.public IS TRUE
    )
  );

CREATE POLICY storage_objects_owner_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY storage_objects_owner_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (owner_id = auth.uid());
