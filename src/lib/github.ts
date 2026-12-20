/**
 * 尝试用 GitHub 登录名 / 数字 ID 查一次头像地址，作为首次建档时的初始头像。
 *
 * CloudBase 的 GitHub OAuth 有时不返回头像字段，所以再兜底查一次公开的 GitHub API；
 * 查不到（网络错误、限流、账号不存在）就返回 null，不影响登录流程。
 */
export async function fetchGitHubAvatar(login: string | null): Promise<string | null> {
  const key = (login ?? '').trim()
  if (!key) return null

  const endpoint = /^\d+$/.test(key)
    ? `https://api.github.com/user/${key}`
    : `https://api.github.com/users/${encodeURIComponent(key)}`

  try {
    const response = await fetch(endpoint, {
      headers: { Accept: 'application/vnd.github+json' },
      // 网络不通时（GitHub API 被墙 / 超时）别把登录初始化卡住，3 秒后直接走兜底头像
      signal: AbortSignal.timeout(3000),
    })
    if (!response.ok) return fallbackAvatar(key)
    const data = (await response.json()) as { avatar_url?: unknown }
    if (typeof data.avatar_url === 'string' && data.avatar_url) return data.avatar_url
  } catch {
    // 忽略网络错误，走下面的兜底
  }

  return fallbackAvatar(key)
}

/** GitHub 头像的固定跳转地址（不依赖 API，失败时兜底）。 */
function fallbackAvatar(login: string): string | null {
  if (/^\d+$/.test(login)) return `https://avatars.githubusercontent.com/u/${login}?v=4`
  return `https://github.com/${encodeURIComponent(login)}.png?size=200`
}
