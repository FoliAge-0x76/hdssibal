import { ref, watch } from 'vue'

export type Theme = 'light' | 'dark'

/**
 * 必须与 src/styles/main.css 中 :root 的默认行为保持一致：
 * 未显式设置 data-theme 时，CSS 侧已通过 prefers-color-scheme 跟随系统。
 * 这里只在用户「主动选择过」时写入 data-theme。
 */
const STORAGE_KEY = 'hdssibal:theme'

function readStoredTheme(): Theme | null {
  const saved = localStorage.getItem(STORAGE_KEY)
  return saved === 'light' || saved === 'dark' ? saved : null
}

/**
 * 模块级单例：多个组件调用 useTheme() 时共享同一份状态。
 */
const theme = ref<Theme>(readStoredTheme() ?? 'dark')

watch(
  theme,
  (value) => {
    document.documentElement.dataset.theme = value
    localStorage.setItem(STORAGE_KEY, value)
  },
  { immediate: true },
)

export function useTheme() {
  function toggleTheme(): void {
    theme.value = theme.value === 'dark' ? 'light' : 'dark'
  }

  return { theme, toggleTheme }
}
