import { createClient, type SupabaseClient } from '@supabase/supabase-js'

/**
 * 后端未配置时抛出，让界面能给出「改哪个文件、改完要重启」这类可操作的提示，
 * 而不是让调用方拿到一个 undefined 然后在下游报莫名其妙的错。
 */
export class SupabaseConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SupabaseConfigError'
  }
}

// .env.example 里的占位值：忘记替换时同样按「未配置」处理，避免拿假地址去请求。
const PLACEHOLDER_URL = 'https://your-project-ref.supabase.co'
const PLACEHOLDER_KEY = 'your-anon-public-key'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

function detectConfigError(): SupabaseConfigError | null {
  const missing: string[] = []

  if (!supabaseUrl || supabaseUrl === PLACEHOLDER_URL) {
    missing.push('VITE_SUPABASE_URL')
  }
  if (!supabaseAnonKey || supabaseAnonKey === PLACEHOLDER_KEY) {
    missing.push('VITE_SUPABASE_ANON_KEY')
  }

  if (missing.length === 0) return null

  return new SupabaseConfigError(
    `后端尚未配置：请在 .env.local 中填写 ${missing.join(' 和 ')}（模板见 .env.example），改完需重启 dev server。`,
  )
}

/** 模块加载时就算好，界面可以直接用它决定是否显示登录入口。 */
export const supabaseConfigError = detectConfigError()

export function isSupabaseConfigured(): boolean {
  return supabaseConfigError === null
}

let client: SupabaseClient | null = null

/**
 * 懒加载单例。缺配置时抛错而不是返回 undefined；
 * 静态页面不依赖后端，因此不会因为没配环境变量就整站白屏。
 */
export function getSupabase(): SupabaseClient {
  if (supabaseConfigError) throw supabaseConfigError

  if (!client) {
    client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        // 从 GitHub 授权回来时，Supabase 把 token 放在 URL 里，交给它自己解析
        detectSessionInUrl: true,
      },
    })
  }

  return client
}
