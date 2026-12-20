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

type SignedUrlItem = { path: string; fullSignedURL: string | null; error: string | null }

type StorageFileApi = {
  upload(
    path: string,
    body: Blob | File,
    options?: { contentType?: string; upsert?: boolean },
  ): Promise<{ data: unknown; error: StorageError }>
  update(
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
  createSignedUrls(
    paths: string[],
    expiresIn: number,
    options?: { download?: string | boolean },
  ): Promise<{ data: SignedUrlItem[] | null; error: StorageError }>
  getPublicUrl(path: string): { data: { publicUrl: string } | null }
}

type StorageClient = {
  from(bucket: string): StorageFileApi
}

function bucket(name: string): StorageFileApi {
  const app = getCloudBase() as unknown as { storage: StorageClient }
  return app.storage.from(name)
}

export function validateCoverType(file: File): string | null {
  if (!ALLOWED_COVER_TYPES.includes(file.type)) {
    return '封面需为 PNG / JPG / WebP'
  }
  return null
}

export function validateCover(file: File): string | null {
  const typeError = validateCoverType(file)
  if (typeError) return typeError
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

/** 上传个人主页背景图（沿用 covers 桶，前缀 profile-banners/）。 */
export async function uploadProfileBanner(file: File): Promise<string> {
  const ext = EXT_BY_TYPE[file.type] ?? 'webp'
  const path = `profile-banners/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`
  const { error } = await bucket(COVERS_BUCKET).upload(path, file, { contentType: file.type })
  if (error) {
    throw new Error(
      `背景图上传失败：${error.message ?? '未知错误'}。请确认已执行迁移 0011（profile-banners 写入策略）。`,
    )
  }

  const { data } = bucket(COVERS_BUCKET).getPublicUrl(path)
  if (!data?.publicUrl) throw new Error('背景图已上传，但没能拿到访问地址')
  return data.publicUrl
}

/** 上传用户头像（沿用 covers 桶，前缀 profile-avatars/）。 */
export async function uploadProfileAvatar(file: File): Promise<string> {
  const ext = EXT_BY_TYPE[file.type] ?? 'webp'
  const path = `profile-avatars/${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${ext}`
  const { error } = await bucket(COVERS_BUCKET).upload(path, file, { contentType: file.type })
  if (error) {
    throw new Error(
      `头像上传失败：${error.message ?? '未知错误'}。请确认已执行迁移 0012（profile-avatars 写入策略）。`,
    )
  }

  const { data } = bucket(COVERS_BUCKET).getPublicUrl(path)
  if (!data?.publicUrl) throw new Error('头像已上传，但没能拿到访问地址')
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

/**
 * 覆盖已存在的对象。投稿后修改三件套时用：
 * 对象已经存在，普通 upload(POST) 会被当成重复创建，所以先走 update(PUT)，
 * 失败再退回带 `x-upsert` 的 upload。
 */
export async function replaceWorkObject(
  path: string,
  body: Blob | File,
  contentType: string,
): Promise<void> {
  const { error } = await bucket(WORKS_BUCKET).update(path, body, { contentType })
  if (!error) return

  const { error: upsertError } = await bucket(WORKS_BUCKET).upload(path, body, {
    contentType,
    upsert: true,
  })
  if (upsertError) {
    throw new Error(`替换 ${path} 失败：${upsertError.message ?? error.message ?? '未知错误'}`)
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
 * 控制台删除作品时清理三件套 / 缩略图。
 * 与 removeWorkObjects 不同，失败会抛出，让控制台明确提示管理员再试一次。
 */
export async function purgeWorkObjects(paths: string[]): Promise<void> {
  const targets = paths.filter(Boolean)
  if (!targets.length) return

  const { error } = await bucket(WORKS_BUCKET).remove(targets)
  if (error) throw new Error(`清理作品文件失败：${error.message ?? '未知错误'}`)
}

/**
 * 前端域名不在 CloudBase 安全来源白名单里时（体验版加不了），签名地址被浏览器 fetch 会被 CORS 拦。
 * 设置了 VITE_API_PROXY 就把签名地址的域名换成代理网关，由云函数 api-proxy 转发（见 DEVELOPMENT 5.4）。
 * 只用于会被 fetch 的三件套地址；缩略图、封面走 `<img>`，不需要 CORS。
 */
function viaProxy(url: string): string {
  const proxy = import.meta.env.VITE_API_PROXY?.trim()
  if (!proxy) return url
  const host = proxy.replace(/^https?:\/\//, '').replace(/\/+$/, '')
  return url.replace(/^https?:\/\/[^/]+/, `https://${host}`)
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
  return viaProxy(data.fullSignedURL)
}

/** 缩略图签名有效期：7 天。缩略图是展示用的小图，长有效期换来可缓存、少签名。 */
const THUMB_URL_TTL = 7 * 24 * 3600

/**
 * 列表缩略图地址。
 *
 * works 是私有 bucket，`/object/public/...` 对私有桶无效（网关直接 404），
 * 但 `%/thumb.webp` 的 SELECT 策略对匿名放行，所以匿名也能批量签发带 token 的临时地址。
 * 返回 `{ 对象路径: 签名地址 }`，拿不到的那几条直接缺省（卡片退回占位图）。
 */
export async function createWorkThumbUrls(paths: string[]): Promise<Record<string, string>> {
  const unique = Array.from(new Set(paths.filter(Boolean)))
  if (!unique.length) return {}

  try {
    const { data, error } = await bucket(WORKS_BUCKET).createSignedUrls(unique, THUMB_URL_TTL)
    if (error || !data) return {}
    return Object.fromEntries(
      data
        .filter((item): item is SignedUrlItem & { fullSignedURL: string } =>
          Boolean(item.fullSignedURL),
        )
        .map((item) => [item.path, item.fullSignedURL]),
    )
  } catch (caught) {
    console.warn('[storage] 生成缩略图链接失败：', caught)
    return {}
  }
}
