import type { EventFormat } from './rdb'

export const COMPETITION_TYPES = [{ value: 'chart_creation', label: '谱面创作赛' }] as const

export const EVENT_FORMATS: { value: EventFormat; label: string; hint: string }[] = [
  { value: 'solo_normal', label: '个人常规战', hint: '以个人名义参赛，作品署名公开' },
  { value: 'solo_no_name', label: '个人无名战', hint: '以个人名义参赛，展示时隐藏署名' },
  { value: 'team', label: '团队战', hint: '以队伍为单位统计成绩' },
]

export function formatLabel(value: string): string {
  return EVENT_FORMATS.find((item) => item.value === value)?.label ?? value
}

export function competitionLabel(value: string): string {
  return COMPETITION_TYPES.find((item) => item.value === value)?.label ?? value
}

/** ISO 时间 → datetime-local 输入框需要的本地时间字符串。 */
export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return ''
  const date = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`
}

/** datetime-local 输入值（本地时间）→ 带时区的 ISO 字符串。 */
export function fromLocalInput(value: string): string {
  return value ? new Date(value).toISOString() : ''
}

/** 标题转 slug：非 ASCII 时退化为随机短链。 */
export function slugify(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)

  return base || `event-${Math.random().toString(36).slice(2, 8)}`
}
