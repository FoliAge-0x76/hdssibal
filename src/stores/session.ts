import type { Session } from '@supabase/supabase-js'
import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { getSupabase, isSupabaseConfigured, supabaseConfigError } from '@/lib/supabase'

type GitHubMetadata = {
  user_name?: string
  name?: string
  full_name?: string
  avatar_url?: string
}

function toMessage(value: unknown): string {
  if (value instanceof Error) return value.message
  if (typeof value === 'string') return value
  return '未知错误'
}

export const useSessionStore = defineStore('session', () => {
  const configured = isSupabaseConfigured()

  const session = ref<Session | null>(null)
  const initializing = ref(configured)
  const pending = ref(false)
  const error = ref<string | null>(supabaseConfigError?.message ?? null)

  const user = computed(() => session.value?.user ?? null)

  const metadata = computed<GitHubMetadata>(
    () => (user.value?.user_metadata ?? {}) as GitHubMetadata,
  )

  const displayName = computed(
    () =>
      metadata.value.user_name ?? metadata.value.name ?? metadata.value.full_name ?? '已登录用户',
  )

  const avatarUrl = computed(() => metadata.value.avatar_url ?? null)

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
      const supabase = getSupabase()

      const { data, error: sessionError } = await supabase.auth.getSession()
      if (sessionError) {
        error.value = `读取登录状态失败：${sessionError.message}`
      } else {
        session.value = data.session
      }

      const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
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

  /** 跳转到 GitHub 授权页；浏览器离开本站后由 Supabase 回跳并恢复会话。 */
  async function signInWithGitHub(): Promise<void> {
    if (!configured) {
      error.value = supabaseConfigError?.message ?? '后端尚未配置，暂时无法登录。'
      return
    }

    pending.value = true
    error.value = null

    try {
      const { error: signInError } = await getSupabase().auth.signInWithOAuth({
        provider: 'github',
        options: {
          // 必须与 Supabase → Authentication → URL Configuration 的白名单一致
          redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}`,
        },
      })
      if (signInError) throw signInError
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
      const { error: signOutError } = await getSupabase().auth.signOut()
      if (signOutError) throw signOutError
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
