/// <reference types="vite/client" />

/**
 * 前端可用的环境变量白名单。
 *
 * 只有以 VITE_ 开头的变量会被 Vite 注入前端，因此这里**只应声明公开值**。
 * service_role key 等服务器密钥一律不得声明在此处。
 */
interface ImportMetaEnv {
  /** Supabase 项目 URL，公开值 */
  readonly VITE_SUPABASE_URL: string
  /** Supabase 匿名密钥，公开值 */
  readonly VITE_SUPABASE_ANON_KEY: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
