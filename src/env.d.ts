/// <reference types="vite/client" />

/**
 * 前端可用的环境变量白名单。
 *
 * 只有以 VITE_ 开头的变量会被 Vite 注入前端，因此这里**只应声明公开值**。
 * CloudBase 的 API Key（service_role 等价物）一律不得声明在此处。
 */
interface ImportMetaEnv {
  /** CloudBase 环境 ID，公开值 */
  readonly VITE_CLOUDBASE_ENV_ID: string
  /** CloudBase 地域，如 ap-shanghai */
  readonly VITE_CLOUDBASE_REGION: string
  /** CloudBase Publishable Key，公开值（等价于 Supabase 的 anon key） */
  readonly VITE_CLOUDBASE_PUBLISHABLE_KEY: string
  /** 云存储 CDN 域名，用于把 fileID 拼成长期可用的封面地址 */
  readonly VITE_CLOUDBASE_STORAGE_DOMAIN: string
  /** pgstore bucket 名（PG 模式云存储），留空则退回 legacy 上传 */
  readonly VITE_CLOUDBASE_PGSTORE_BUCKET: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
