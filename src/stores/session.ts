import { defineStore } from 'pinia'
import { computed, ref } from 'vue'

import { cloudbaseConfigError, getCloudBase, isCloudBaseConfigured } from '@/lib/cloudbase'
import { fetchGitHubAvatar } from '@/lib/github'
import { getProfileRecord, getRole, syncProfile } from '@/lib/rdb'

/** CloudBase 的 OAuth 用户把资料放在 user_metadata 里，字段名与 GitHub 的略有差异。 */
type CloudBaseUserMetadata = {
  name?: string
  nickName?: string
  username?: string
  user_name?: string
  avatarUrl?: string
  picture?: string
}

type CloudBaseUser = {
  uid?: string
  id?: string
  user_id?: string
  sub?: string
  email?: string
  user_metadata?: CloudBaseUserMetadata
}

/** 不同版本的 SDK 把用户标识放在不同字段上，这里统一收口。 */
function resolveUserId(
  user: CloudBaseUser | null,
  session: CloudBaseSession | null,
): string | null {
  if (!user) return session?.sub ?? null
  return user.uid ?? user.id ?? user.user_id ?? user.sub ?? session?.sub ?? null
}

type CloudBaseSession = {
  access_token?: string
  sub?: string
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

  const githubName = computed(
    () => metadata.value.name ?? metadata.value.nickName ?? metadata.value.username ?? '已登录用户',
  )
  const githubAvatar = computed(() => metadata.value.avatarUrl ?? metadata.value.picture ?? null)

  /** profiles 里用户自己改过的资料（优先于 GitHub 资料） */
  const profileDisplayName = ref<string | null>(null)
  const profileAvatarUrl = ref<string | null>(null)

  const displayName = computed(() => profileDisplayName.value ?? githubName.value)

  const avatarUrl = computed(() => profileAvatarUrl.value ?? githubAvatar.value)

  /** 站点角色：来自 profiles.role，不能用前端任何字段代替。 */
  const role = ref<'user' | 'admin'>('user')
  const isAdmin = computed(() => role.value === 'admin')

  let unsubscribe: (() => void) | null = null
  let initialized = false

  /** 重新读取 profiles（个人资料保存后刷新顶栏昵称 / 角色）。 */
  async function refreshProfile(): Promise<void> {
    const userId = resolveUserId(user.value, session.value)
    if (!userId) {
      profileDisplayName.value = null
      profileAvatarUrl.value = null
      role.value = 'user'
      return
    }

    try {
      const profile = await getProfileRecord(userId)
      profileDisplayName.value = profile?.display_name ?? null
      profileAvatarUrl.value = profile?.avatar_url ?? null
      if (profile?.role) role.value = profile.role
    } catch {
      // 资料读取失败不影响登录态，顶栏退回 GitHub 资料
    }
  }

  /**
   * 登录后把 GitHub 资料同步进 profiles（后续展示名、主催归属都依赖它），
   * 同时取出站点角色。失败不阻塞登录，只记一条错误。
   */
  async function syncAfterSignIn(nextSession: CloudBaseSession | null): Promise<void> {
    const currentUser = nextSession?.user ?? null
    const userId = resolveUserId(currentUser, nextSession)
    if (!userId) {
      role.value = 'user'
      profileDisplayName.value = null
      profileAvatarUrl.value = null
      return
    }

    try {
      const githubLogin = metadata.value.user_name ?? metadata.value.username ?? null
      // OAuth 没带头像时，再尝试用 GitHub 账号查一次，作为首次建档的初始头像
      const avatar = githubAvatar.value ?? (await fetchGitHubAvatar(githubLogin))

      await syncProfile({
        id: userId,
        githubLogin,
        displayName: githubName.value,
        avatarUrl: avatar,
      })
      role.value = await getRole(userId)
      await refreshProfile()
    } catch (caught) {
      error.value = toMessage(caught)
    }
  }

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
        await syncAfterSignIn(session.value)
      }

      const { data: listener } = auth.onAuthStateChange((_event, nextSession) => {
        session.value = nextSession
        error.value = null
        void syncAfterSignIn(nextSession)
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
        // 必须与 CloudBase 控制台里身份源的 Id 一致（默认 github；生产可用 VITE_AUTH_PROVIDER 指定第二个身份源）
        provider: import.meta.env.VITE_AUTH_PROVIDER?.trim() || 'github',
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
      role.value = 'user'
      profileDisplayName.value = null
      profileAvatarUrl.value = null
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
    userId: computed(() => resolveUserId(user.value, session.value)),
    displayName,
    avatarUrl,
    role,
    isAdmin,
    initializing,
    pending,
    error,
    init,
    signInWithGitHub,
    signOut,
    refreshProfile,
    dispose,
  }
})
