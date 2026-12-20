/** 星级配色档位：1–2 星青绿 / 3–4 星橙 / 5 星金（对应 main.css 的 --star-* 变量） */
export type StarTier = 'low' | 'mid' | 'top'

export function starTier(score: number | null | undefined): StarTier {
  const value = Number(score ?? 0)
  if (value >= 5) return 'top'
  if (value >= 3) return 'mid'
  return 'low'
}
