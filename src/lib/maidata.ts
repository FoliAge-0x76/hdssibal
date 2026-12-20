/**
 * maidata.txt（Simai 谱面文件）的元信息解析。
 *
 * 文件主体是一堆 `&key=value` 行：
 *   &title / &artist / &genre / &bpm
 *   &des        谱面作者（全局）
 *   &des_N      第 N 个难度的谱面作者
 *   &lv_N       第 N 个难度的等级
 *   &levels     旧格式：逗号分隔的等级列表
 *   &inote_N    第 N 个难度的谱面正文（内容很长，这里只记「存在」）
 */

export type MaidataDifficulty = {
  index: number
  name: string
  level: string
  designer: string
}

export type MaidataMeta = {
  title: string
  artist: string
  designers: string[]
  difficulties: MaidataDifficulty[]
  bpm: string
}

const DIFFICULTY_NAMES = ['Basic', 'Advanced', 'Expert', 'Master', 'Re:MASTER']

export type ChartDifficultyLevel = { index: number; level: string }

/**
 * 难度色块上的文案：难度分类数 ≤ 2 个时带上难度名称（如「Re:MASTER 14」），
 * 3 个及以上只显示等级数字（省地方，颜色已代表难度）。
 */
export function difficultyLabel(index: number, level: string, total: number): string {
  return total <= 2 ? `${difficultyName(index)} ${level}`.trim() : level
}

/** 只保留有等级的难度，供 works.difficulties 落库与作品墙卡片展示。 */
export function pickDifficultyLevels(
  meta: MaidataMeta | null | undefined,
): ChartDifficultyLevel[] | null {
  const items = (meta?.difficulties ?? [])
    .filter((item) => item.level)
    .map((item) => ({ index: item.index, level: item.level }))
  return items.length ? items : null
}

export function difficultyName(index: number): string {
  return DIFFICULTY_NAMES[index - 1] ?? `难度 ${index}`
}

export function parseMaidata(raw: string): MaidataMeta {
  const fields = new Map<string, string>()

  for (const line of raw.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('&')) continue

    const eq = trimmed.indexOf('=')
    if (eq < 0) continue

    const key = trimmed.slice(1, eq).trim().toLowerCase()
    if (!key || fields.has(key)) continue

    // 谱面正文可能几十 KB，只需要知道这个难度存在
    fields.set(key, key.startsWith('inote') ? '' : trimmed.slice(eq + 1).trim())
  }

  const legacyLevels = (fields.get('levels') ?? '').split(',').map((value) => value.trim())
  const fallbackDesigner = fields.get('des') ?? ''

  const difficulties: MaidataDifficulty[] = []
  for (let index = 1; index <= 5; index += 1) {
    const hasChart = fields.has(`inote_${index}`)
    const level = fields.get(`lv_${index}`) ?? legacyLevels[index - 1] ?? ''
    if (!hasChart && !level) continue

    difficulties.push({
      index,
      name: difficultyName(index),
      level,
      designer: fields.get(`des_${index}`) ?? '',
    })
  }

  const designers = Array.from(
    new Set(difficulties.map((item) => item.designer || fallbackDesigner).filter(Boolean)),
  )

  return {
    title: fields.get('title') ?? '',
    artist: fields.get('artist') ?? '',
    designers,
    difficulties,
    bpm: fields.get('bpm') ?? fields.get('wholebpm') ?? '',
  }
}
