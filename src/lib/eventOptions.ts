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

/** 历史 / 预留的赛事类型（暂时没有对应的表单选项，仅用于展示与图标判断） */
const COMPETITION_LABEL_FALLBACK: Record<string, string> = {
  competitive: '竞技赛',
  arena: '竞技赛',
}

export function competitionLabel(value: string): string {
  return (
    COMPETITION_TYPES.find((item) => item.value === value)?.label ??
    COMPETITION_LABEL_FALLBACK[value] ??
    value
  )
}

export type SeasonKey = 'spring' | 'summer' | 'autumn' | 'winter'

export const SEASON_LABELS: Record<SeasonKey, string> = {
  spring: '春季',
  summer: '夏季',
  autumn: '秋季',
  winter: '冬季',
}

/** 按举办时间的月份判断季节：2–4 春、5–7 夏、8–10 秋、11–1 冬（按本地时间算）。 */
export function seasonOf(iso: string | null | undefined): SeasonKey {
  const date = new Date(iso ?? '')
  const month = Number.isNaN(date.getTime()) ? 0 : date.getMonth()
  if (month >= 1 && month <= 3) return 'spring'
  if (month >= 4 && month <= 6) return 'summer'
  if (month >= 7 && month <= 9) return 'autumn'
  return 'winter'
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
