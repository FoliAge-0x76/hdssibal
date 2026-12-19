import { getCloudBase } from './cloudbase'

/**
 * 云存储访问层（PG 模式 pgstore）。
 *
 * 业务代码只通过本文件访问云存储，不直接 import CloudBase 存储 SDK ——
 * 以后若迁到 R2，只需替换这一个文件（REQUIREMENTS 17.13）。
 *
 * bucket 与权限不在客户端创建，见：
 *   - db/migrations/0004_event_cover_storage.sql（covers，公开读）
 *   - db/migrations/0006_works_storage.sql（works，登录可读，缩略图匿名可读）
 */
const COVERS_BUCKET = import.meta.env.VITE_CLOUDBASE_COVERS_BUCKET || 'covers'
const WORKS_BUCKET = import.meta.env.VITE_CLOUDBASE_WORKS_BUCKET || 'works'

const MAX_COVER_BYTES = 2 * 1024 * 1024
const ALLOWED_COVER_TYPES = ['image/png', 'image/jpeg', 'image/webp']
const EXT_BY_TYPE: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
}

type StorageError = { message?: string } | null

type StorageFileApi = {
  upload(
    path: string,
    body: Blob | File,
    options?: { contentType?: string },
  ): Promise<{ data: unknown; error: StorageError }>
  remove(paths: string[]): Promise<{ data: unknown; error: StorageError }>
  createSignedUrl(
    path: string,
    expiresIn: number,
    options?: { download?: string | boolean },
  ): Promise<{ data: { fullSignedURL: string } | null; error: StorageError }>
  getPublicUrl(path: string): { data: { publicUrl: string } | null }
}

type StorageClient = {
  from(bucket: string): StorageFileApi
}

function bucket(name: string): StorageFileApi {
  const app = getCloudBase() as unknown as { storage: StorageClient }
  return app.storage.from(name)
}

export function validateCover(file: File): string | null {
  if (!ALLOWED_COVER_TYPES.includes(file.type)) {
    return '封面需为 PNG / JPG / WebP'
  }
  if (file.size > MAX_COVER_BYTES) {
    return `封面 ${(file.size / 1024 / 1024).toFixed(1)} MB，超过 2 MB，请压缩后再上传`
  }
  return null
}

function coverPath(file: File): string {
  const ext = EXT_BY_TYPE[file.type] ?? 'png'
  return `event-covers/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`
}

export async function uploadEventCover(file: File): Promise<string> {
  const path = coverPath(file)
  const { error } = await bucket(COVERS_BUCKET).upload(path, file, { contentType: file.type })
  if (error) {
    throw new Error(
      `封面上传失败：${error.message ?? '未知错误'}。请确认环境里存在 ${COVERS_BUCKET} 桶（storage.buckets）且已执行 0004 迁移。`,
    )
  }

  const { data } = bucket(COVERS_BUCKET).getPublicUrl(path)
  if (!data?.publicUrl) throw new Error('封面已上传，但没能拿到访问地址')
  return data.publicUrl
}

/** 上传三件套 / 缩略图。路径固定为 `{workId}/{固定文件名}`。 */
export async function uploadWorkObject(
  path: string,
  body: Blob | File,
  contentType: string,
): Promise<void> {
  const { error } = await bucket(WORKS_BUCKET).upload(path, body, { contentType })
  if (error) {
    throw new Error(`上传 ${path} 失败：${error.message ?? '未知错误'}`)
  }
}

/** 上传中途失败时的回滚清理。清理失败只记日志，不掩盖主流程的错误。 */
export async function removeWorkObjects(paths: string[]): Promise<void> {
  if (!paths.length) return
  try {
    const { error } = await bucket(WORKS_BUCKET).remove(paths)
    if (error) console.warn('[storage] 清理作品文件失败：', error.message)
  } catch (caught) {
    console.warn('[storage] 清理作品文件失败：', caught)
  }
}

/**
 * 三件套下载链接。works 桶是私有的，只对登录用户签发带签名的临时地址，
 * 默认 1 小时过期。
 */
export async function createWorkDownloadUrl(
  path: string,
  filename: string,
  expiresIn = 3600,
): Promise<string> {
  const { data, error } = await bucket(WORKS_BUCKET).createSignedUrl(path, expiresIn, {
    download: filename,
  })
  if (error || !data) throw new Error(error?.message ?? '生成下载链接失败')
  return data.fullSignedURL
}

/** 列表缩略图地址：匿名可读（RLS 只放行 `%/thumb.webp`）。 */
export function getWorkThumbUrl(path: string): string {
  return bucket(WORKS_BUCKET).getPublicUrl(path).data?.publicUrl ?? ''
}
