import { getCloudBase } from './cloudbase'

/**
 * 活动封面上传。
 *
 * PG 模式走 pgstore bucket（`app.storage.from(bucket).upload()`，与 Supabase Storage 同范式）。
 * bucket 名由 `VITE_CLOUDBASE_PGSTORE_BUCKET` 指定，桶本身与 RLS 策略由
 * `db/migrations/0004_event_cover_storage.sql` 创建（客户端没有建桶权限）。
 * 未配置 bucket 名时退回 legacy 云存储（`uploadFile`），仅适用于传统模式环境。
 */
const PGSTORE_BUCKET = import.meta.env.VITE_CLOUDBASE_PGSTORE_BUCKET
const STORAGE_DOMAIN = import.meta.env.VITE_CLOUDBASE_STORAGE_DOMAIN

const MAX_BYTES = 2 * 1024 * 1024
const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp']
const EXT_BY_TYPE: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
}

type StorageError = { message?: string } | null

type StorageFileApi = {
  upload(
    path: string,
    body: File,
    options?: { contentType?: string },
  ): Promise<{ data: unknown; error: StorageError }>
  getPublicUrl(path: string): { data: { publicUrl: string } | null }
}

type StorageClient = {
  from(bucket: string): StorageFileApi
}

export function validateCover(file: File): string | null {
  if (!ALLOWED_TYPES.includes(file.type)) {
    return '封面需为 PNG / JPG / WebP'
  }
  if (file.size > MAX_BYTES) {
    return `封面 ${(file.size / 1024 / 1024).toFixed(1)} MB，超过 2 MB，请压缩后再上传`
  }
  return null
}

function coverPath(file: File): string {
  const ext = EXT_BY_TYPE[file.type] ?? 'png'
  return `event-covers/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`
}

export async function uploadEventCover(file: File): Promise<string> {
  const app = getCloudBase()

  if (PGSTORE_BUCKET) {
    const storage = (app as unknown as { storage: StorageClient }).storage
    const bucket = storage.from(PGSTORE_BUCKET)
    const path = coverPath(file)

    const { error } = await bucket.upload(path, file, { contentType: file.type })
    if (error) {
      throw new Error(
        `封面上传失败：${error.message ?? '未知错误'}。若提示 bucket 不存在，请确认环境里已创建 ${PGSTORE_BUCKET} 桶（storage.buckets 里有对应行且 public = true）。`,
      )
    }

    const { data } = bucket.getPublicUrl(path)
    if (!data?.publicUrl) throw new Error('封面已上传，但没能拿到访问地址')
    return data.publicUrl
  }

  const cloudPath = coverPath(file)
  const uploaded = await app.uploadFile({ cloudPath, filePath: file })
  const fileId = (uploaded as unknown as { fileID: string }).fileID

  if (STORAGE_DOMAIN) {
    // fileID 形如 cloud://<env>.<bucket>/event-covers/xxx.png
    const pathInBucket = fileId.replace(/^cloud:\/\/[^/]+\//, '')
    return `https://${STORAGE_DOMAIN}/${pathInBucket}`
  }

  const result = (await app.getTempFileURL({ fileList: [fileId] })) as unknown as {
    fileList: { tempFileURL: string }[]
  }
  const url = result.fileList?.[0]?.tempFileURL
  if (!url) throw new Error('封面已上传，但没能拿到访问地址')
  return url
}
