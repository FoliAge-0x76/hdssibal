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
  /** 活动封面 bucket 名（PG 模式云存储），留空用默认值 covers */
  readonly VITE_CLOUDBASE_COVERS_BUCKET: string
  /** 投稿三件套 bucket 名（PG 模式云存储），留空用默认值 works */
  readonly VITE_CLOUDBASE_WORKS_BUCKET: string
  /**
   * CloudBase 里 GitHub 身份源的 Id，留空用默认值 github。
   * 生产域名与 localhost 不能共用同一个 GitHub OAuth App 的回调地址，
   * 所以在 CloudBase 里另建一个身份源（如 github-prod）给线上用，本地仍用 github。
   */
  readonly VITE_AUTH_PROVIDER?: string
  /**
   * 可选：CloudBase 请求的反向代理根地址（云函数 api-proxy 的网关域名）。
   * 仅在前端域名不在 CloudBase 安全来源白名单里时用，见 docs/DEVELOPMENT.md 5.4。
   */
  readonly VITE_API_PROXY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
