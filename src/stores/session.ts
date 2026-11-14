import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { cloudbaseConfigError, getCloudBase, isCloudBaseConfigured } from '@/lib/cloudbase'

/** CloudBase 的 OAuth 用户把资料放在 user_metadata 里，字段名与 GitHub 的略有差异。 */
type CloudBaseUserMetadata = {
  name?: string
  nickName?: string
  username?: string
  avatarUrl?: string
  picture?: string
}

type CloudBaseUser = {
  uid?: string
  email?: string
  user_metadata?: CloudBaseUserMetadata
}

type CloudBaseSession = {
  access_token?: string
  user: CloudBaseUser
}

function toMessage(value: unknown): string {
  if (value instanceof Error) return value.message
  if (typeof value === 'string') return value
  return '未知错误'
}

export const useSessionStore = defineStore('session', () => {
  const configured = isCloudBaseConfigured()

  const session = ref<CloudBaseSession | null>(null)
  const initializing = ref(configured)
  const pending = ref(false)
  const error = ref<string | null>(cloudbaseConfigError?.message ?? null)

  const user = computed(() => session.value?.user ?? null)

  const metadata = computed<CloudBaseUserMetadata>(() => user.value?.user_metadata ?? {})

  const displayName = computed(
    () =>
      metadata.value.name ??
      metadata.value.nickName ??
      metadata.value.username ??
      '已登录用户',
  )

  const avatarUrl = computed(() => metadata.value.avatarUrl ?? metadata.value.picture ?? null)

  let unsubscribe: (() => void) | null = null
  let initialized = false

  /**
   * 读取已有会话并订阅登录态变化。应用启动时调用，
   * 返回的 Promise 不需要 await：失败会落到 error 上由界面提示。
   */
  async function init(): Promise<void> {
    if (!configured) {
      initializing.value = false
      return
    }
    if (initialized) return
    initialized = true

    try {
      const auth = getCloudBase().auth

      const { data, error: sessionError } = await auth.getSession()
      if (sessionError) {
        error.value = `读取登录状态失败：${sessionError.message}`
      } else {
        session.value = data.session ?? null
      }

      const { data: listener } = auth.onAuthStateChange((_event, nextSession) => {
        session.value = nextSession
        error.value = null
      })
      unsubscribe = () => listener.subscription.unsubscribe()
    } catch (caught) {
      error.value = toMessage(caught)
    } finally {
      initializing.value = false
    }
  }

  /** 跳转到 GitHub 授权页；由 CloudBase 完成回调与会话签发。 */
  async function signInWithGitHub(): Promise<void> {
    if (!configured) {
      error.value = cloudbaseConfigError?.message ?? '后端尚未配置，暂时无法登录。'
      return
    }

    pending.value = true
    error.value = null

    try {
      const { data, error: signInError } = await getCloudBase().auth.signInWithOAuth({
        // 必须与 CloudBase 控制台里身份源的 Id 一致（默认 github）
        provider: 'github',
        options: {
          // 必须加入 CloudBase 控制台的「安全域名」
          redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`,
        },
      })

      if (signInError) throw signInError
      if (!data?.url) throw new Error('没有拿到 GitHub 授权地址，请检查身份源配置')

      window.location.assign(data.url)
    } catch (caught) {
      error.value = `GitHub 登录失败：${toMessage(caught)}`
    } finally {
      pending.value = false
    }
  }

  async function signOut(): Promise<void> {
    if (!configured) return

    pending.value = true
    error.value = null

    try {
      await getCloudBase().auth.signOut()
    } catch (caught) {
      error.value = `退出登录失败：${toMessage(caught)}`
    } finally {
      pending.value = false
    }
  }

  /** 仅热更新时使用，避免重复订阅 auth 事件。 */
  function dispose(): void {
    unsubscribe?.()
    unsubscribe = null
    initialized = false
  }

  return {
    configured,
    session,
    user,
    displayName,
    avatarUrl,
    initializing,
    pending,
    error,
    init,
    signInWithGitHub,
    signOut,
    dispose,
  }
})
