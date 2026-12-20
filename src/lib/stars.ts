/**
 * 评分：12 分制、6 颗星、半星 = 1 分（分值 1–12 的整数）。
 *
 * 展示约定：
 *   - 第 i 颗星（1–6）由 `starFill(points, i)` 给出填充比例（0 / 0.5 / 1，平均分可带小数）
 *   - 配色档位 `starTier(points)`：10 分（5 星）及以上金色，6 分（3 星）及以上橙色，其余青绿
 *     （对应 main.css 的 --star-low / --star-mid / --star-top）
 */
export type StarTier = 'low' | 'mid' | 'top'

export const MAX_POINTS = 12
export const MAX_STARS = 6

export function starTier(points: number | null | undefined): StarTier {
  const value = Number(points ?? 0)
  if (value >= 10) return 'top'
  if (value >= 6) return 'mid'
  return 'low'
}

/** 第 index 颗星（1–6）的填充比例：0（空）/ 0.5（半星）/ 1（满星），支持平均分带小数 */
export function starFill(points: number | null | undefined, index: number): number {
  const value = Number(points ?? 0)
  return Math.min(1, Math.max(0, value / 2 - (index - 1)))
}

/** 分值 → 星数文案：9 → "4.5"，10 → "5"，1 → "0.5" */
export function formatStars(points: number | null | undefined): string {
  return String(Number(points ?? 0) / 2)
}
