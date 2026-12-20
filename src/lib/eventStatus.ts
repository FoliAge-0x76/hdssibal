/** 活动状态的五种形态，由 5 个时间戳实时派生（REQUIREMENTS 4.2）。 */
export type EventStateKey = 'upcoming' | 'signup' | 'submit' | 'rating' | 'ended'

export type EventTimestamps = {
  signup_opens_at: string
  submit_opens_at: string
  signup_closes_at: string
  submit_closes_at: string
  rating_closes_at: string
}

export type EventState = {
  key: EventStateKey
  /** 徽章上的短文案 */
  badge: string
  /** 一句话说明现在能做什么 */
  hint: string
  tone: 'soon' | 'live' | 'done'
  canSignup: boolean
  canSubmit: boolean
  canRate: boolean
  /** 当前阶段的截止时间；已结束为 null */
  endsAt: string | null
}

const DAY = 24 * 60 * 60 * 1000

function toTime(value: string): number {
  return new Date(value).getTime()
}

/** 「3 天 4 小时」「12 分 30 秒」这类剩余时间文案。 */
export function formatRemaining(endsAt: string | null, now: number): string {
  if (!endsAt) return ''

  const diff = toTime(endsAt) - now
  if (diff <= 0) return '已结束'

  const days = Math.floor(diff / DAY)
  const hours = Math.floor((diff % DAY) / (60 * 60 * 1000))
  const minutes = Math.floor((diff % (60 * 60 * 1000)) / (60 * 1000))
  const seconds = Math.floor((diff % (60 * 1000)) / 1000)

  if (days > 0) return `${days} 天 ${hours} 小时`
  if (hours > 0) return `${hours} 小时 ${minutes} 分`
  return `${minutes} 分 ${seconds} 秒`
}

/**
 * 分钟级「剩余」时长：`3 天 4 小时 12 分` / `2 小时 5 分`（不带秒，为 0 的中间级省略）。
 * 已到点或没有截止时间返回空串（调用方显示「已结束」）。
 */
export function formatRemainingToMinute(endsAt: string | null, now: number): string {
  if (!endsAt) return ''

  const diff = toTime(endsAt) - now
  if (diff <= 0) return ''

  const totalMinutes = Math.ceil(diff / (60 * 1000))
  const days = Math.floor(totalMinutes / (24 * 60))
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60)
  const minutes = totalMinutes % 60
  const parts: string[] = []

  if (days > 0) parts.push(`${days} 天`)
  if (hours > 0) parts.push(`${hours} 小时`)
  if (minutes > 0 || parts.length === 0) parts.push(`${minutes} 分`)

  return parts.join(' ')
}

export function deriveEventState(event: EventTimestamps, now = Date.now()): EventState {
  const signupOpens = toTime(event.signup_opens_at)
  const submitOpens = toTime(event.submit_opens_at)
  const signupCloses = toTime(event.signup_closes_at)
  const submitCloses = toTime(event.submit_closes_at)
  const ratingCloses = toTime(event.rating_closes_at)

  const canSignup = now >= signupOpens && now < signupCloses
  const canSubmit = now >= submitOpens && now < submitCloses
  const canRate = now >= submitOpens && now < ratingCloses

  if (now < signupOpens) {
    return {
      key: 'upcoming',
      badge: '即将开始',
      hint: '报名尚未开放',
      tone: 'soon',
      canSignup: false,
      canSubmit: false,
      canRate: false,
      endsAt: event.signup_opens_at,
    }
  }

  if (now < signupCloses) {
    return {
      key: 'signup',
      badge: '报名中',
      hint: '可以报名；投稿与评分也已开放',
      tone: 'live',
      canSignup,
      canSubmit,
      canRate,
      endsAt: event.signup_closes_at,
    }
  }

  if (now < submitCloses) {
    return {
      key: 'submit',
      badge: '投稿中',
      hint: '投稿与评分同时进行',
      tone: 'live',
      canSignup: false,
      canSubmit,
      canRate,
      endsAt: event.submit_closes_at,
    }
  }

  if (now < ratingCloses) {
    return {
      key: 'rating',
      badge: '评分中',
      hint: '投稿已截止，仍可评分',
      tone: 'live',
      canSignup: false,
      canSubmit: false,
      canRate,
      endsAt: event.rating_closes_at,
    }
  }

  return {
    key: 'ended',
    badge: '已结束',
    hint: '结果已锁定',
    tone: 'done',
    canSignup: false,
    canSubmit: false,
    canRate: false,
    endsAt: null,
  }
}

export type TimelineStep = {
  label: string
  at: string
  state: 'done' | 'current' | 'pending'
}

/** 五个时间点 + 各自的完成 / 当前 / 待办状态，供时间轴使用。 */
export function buildTimeline(event: EventTimestamps, now = Date.now()): TimelineStep[] {
  const steps: { label: string; at: string }[] = [
    { label: '报名开始', at: event.signup_opens_at },
    { label: '投稿开始', at: event.submit_opens_at },
    { label: '报名结束', at: event.signup_closes_at },
    { label: '投稿截止', at: event.submit_closes_at },
    { label: '评分截止', at: event.rating_closes_at },
  ]

  let currentMarked = false

  return steps.map((step) => {
    if (now >= toTime(step.at)) return { ...step, state: 'done' as const }

    if (!currentMarked) {
      currentMarked = true
      return { ...step, state: 'current' as const }
    }

    return { ...step, state: 'pending' as const }
  })
}
