// 使用 app 入口 + 按需注册模块：整包引入会让首包从 ~470 KB 膨胀到 ~950 KB
import cloudbase from '@cloudbase/js-sdk/app'
import { registerAuth } from '@cloudbase/js-sdk/auth'
// 这个 import 有副作用：模块加载时已自动把 mysql / rdb 组件注册到全局实例，
// 因此不要再调用 registerMySQL(cloudbase)，否则会打印 INVALID_OPERATION 重复注册警告。
import '@cloudbase/js-sdk/mysql'
import { registerStorage } from '@cloudbase/js-sdk/storage'

// app 入口在部分版本会自动注册 auth，重复注册会打印 INVALID_OPERATION 警告
if (!cloudbase.auth) {
  registerAuth(cloudbase)
}

// 云存储：提供 app.uploadFile / getTempFileURL（legacy）与 app.storage（pgstore）
if (!(cloudbase as unknown as { storage?: unknown }).storage) {
  registerStorage(cloudbase)
}

/**
 * 后端未配置时抛出，让界面能给出「改哪个文件、改完要重启」这类可操作的提示，
 * 而不是让调用方拿到一个 undefined 然后在下游报莫名其妙的错。
 */
export class CloudBaseConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'CloudBaseConfigError'
  }
}

// .env.example 里的占位值：忘记替换时同样按「未配置」处理，避免拿假环境去请求。
const PLACEHOLDER_ENV_ID = 'your-env-id'
const PLACEHOLDER_KEY = 'your-publishable-key'

const envId = import.meta.env.VITE_CLOUDBASE_ENV_ID
const region = import.meta.env.VITE_CLOUDBASE_REGION || 'ap-shanghai'
const accessKey = import.meta.env.VITE_CLOUDBASE_PUBLISHABLE_KEY

function detectConfigError(): CloudBaseConfigError | null {
  const missing: string[] = []

  if (!envId || envId === PLACEHOLDER_ENV_ID) {
    missing.push('VITE_CLOUDBASE_ENV_ID')
  }
  if (!accessKey || accessKey === PLACEHOLDER_KEY) {
    missing.push('VITE_CLOUDBASE_PUBLISHABLE_KEY')
  }

  if (missing.length === 0) return null

  return new CloudBaseConfigError(
    `后端尚未配置：请在 .env.local 中填写 ${missing.join(' 和 ')}（模板见 .env.example），改完需重启 dev server。`,
  )
}

/** 模块加载时就算好，界面可以直接用它决定是否显示登录入口。 */
export const cloudbaseConfigError = detectConfigError()

export function isCloudBaseConfigured(): boolean {
  return cloudbaseConfigError === null
}

let app: ReturnType<typeof cloudbase.init> | null = null

/**
 * 可选：把所有 CloudBase 请求交给自建的反向代理（云函数 api-proxy）。
 *
 * 只在「前端域名不在 CloudBase 安全来源白名单里」时用（例如静态站在 GitHub Pages 而环境是体验版套餐，
 * 加不了安全域名）。设置后 SDK 的网关地址被改写到代理，由代理补 CORS 头并转发回 CloudBase 网关。
 */
const apiProxy = import.meta.env.VITE_API_PROXY?.trim()

/**
 * 懒加载单例。缺配置时抛错而不是返回 undefined；
 * 静态页面不依赖后端，因此不会因为没配环境变量就整站白屏。
 */
export function getCloudBase(): ReturnType<typeof cloudbase.init> {
  if (cloudbaseConfigError) throw cloudbaseConfigError

  if (!app) {
    app = cloudbase.init({
      env: envId,
      region,
      accessKey,
      auth: {
        // GitHub 授权回来后，从 URL 里还原会话
        detectSessionInUrl: true,
      },
    })

    if (apiProxy) {
      const host = apiProxy.replace(/^https?:\/\//, '').replace(/\/+$/, '')
      // registerEndPointWithKey 在类型声明里没暴露（运行时有），这里按最小形状取一次
      const sdk = cloudbase as unknown as {
        registerEndPointWithKey?: (props: {
          key: 'GATEWAY' | 'CLOUD_API'
          url?: string
          protocol?: 'http' | 'https'
        }) => void
      }
      // GATEWAY 负责 rdb / storage（默认 https://<env>.api.tcloudbasegateway.com/v1），
      // CLOUD_API 负责 auth（默认 https://<env>.api.tcloudbasegateway.com）。
      sdk.registerEndPointWithKey?.({ key: 'GATEWAY', url: `//${host}/v1`, protocol: 'https' })
      sdk.registerEndPointWithKey?.({ key: 'CLOUD_API', url: `//${host}`, protocol: 'https' })
    }
  }

  return app
}
