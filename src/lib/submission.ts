import {
  createWork,
  deleteWork,
  findWorkByTrackSha,
  updateWork,
  type WorkDifficulty,
  type WorkRecord,
  type WorkUpdateInput,
} from './rdb'
import { purgeWorkObjects, removeWorkObjects, replaceWorkObject, uploadWorkObject } from './storage'
import { sha256Hex, sumBytes } from './workFiles'

export type SubmitWorkInput = {
  eventId: string
  userId: string
  title: string
  authorDisplay: string
  description: string | null
  /** 谱面难度（从 maidata.txt 解析），作品墙卡片要展示 */
  difficulties: WorkDifficulty[] | null
  termsVersion: string
  track: File
  chart: File
  bg: File
  thumb: Blob | null
  onStage?: (stage: string) => void
}

/**
 * 投稿三件套的提交编排（REQUIREMENTS 6.3）：
 *   SHA-256 / 查重 → 上传三件套（+ 缩略图）→ 写 works 行（数据库触发器复核文件）→
 *   任一步失败即清理已上传对象，避免留下孤儿文件。
 *
 * 路径约定：`{workId}/track.mp3`、`{workId}/maidata.txt`、`{workId}/bg.png|jpg`、
 * `{workId}/thumb.webp`（见 REQUIREMENTS 8.9）。
 */
export async function submitWork(input: SubmitWorkInput): Promise<string> {
  const { track, chart, bg, thumb } = input
  const workId = crypto.randomUUID()
  const bgExt = bg.name.toLowerCase().endsWith('.png') ? 'png' : 'jpg'
  const bgMime = bgExt === 'png' ? 'image/png' : 'image/jpeg'
  const paths = {
    track: `${workId}/track.mp3`,
    chart: `${workId}/maidata.txt`,
    bg: `${workId}/bg.${bgExt}`,
    thumb: `${workId}/thumb.webp`,
  }

  const stage = input.onStage ?? (() => {})
  const uploaded: string[] = []

  try {
    stage('正在校验音频…')
    const trackSha = await sha256Hex(track)

    // 同届同曲早失败；真正的唯一性由 works_track_sha_unique 兜底
    const duplicate = await findWorkByTrackSha(input.eventId, trackSha).catch(() => null)
    if (duplicate) throw new Error('这首曲子本届已经有人投过，请确认是否重复投稿')

    stage('正在上传 track.mp3…')
    await uploadWorkObject(paths.track, track, 'audio/mpeg')
    uploaded.push(paths.track)

    stage('正在上传 maidata.txt…')
    await uploadWorkObject(paths.chart, chart, 'text/plain')
    uploaded.push(paths.chart)

    stage('正在上传背景图…')
    await uploadWorkObject(paths.bg, bg, bgMime)
    uploaded.push(paths.bg)

    if (thumb) {
      stage('正在上传缩略图…')
      await uploadWorkObject(paths.thumb, thumb, 'image/webp')
      uploaded.push(paths.thumb)
    }

    stage('正在发布作品…')
    await createWork({
      id: workId,
      eventId: input.eventId,
      userId: input.userId,
      title: input.title,
      authorDisplay: input.authorDisplay,
      description: input.description,
      trackPath: paths.track,
      trackBytes: track.size,
      trackSha256: trackSha,
      chartPath: paths.chart,
      chartBytes: chart.size,
      bgPath: paths.bg,
      bgBytes: bg.size,
      bgMime,
      thumbPath: thumb ? paths.thumb : null,
      totalBytes: sumBytes({ track, chart, bg }),
      termsVersion: input.termsVersion,
      difficulties: input.difficulties,
    })

    return workId
  } catch (caught) {
    await removeWorkObjects(uploaded)
    throw caught
  }
}

export type UpdateWorkInput = {
  work: WorkRecord
  title: string
  description: string | null
  /** 换了谱面才传新的难度；undefined 表示不动库里已有的 */
  difficulties?: WorkDifficulty[] | null
  /** 只传要替换的文件；null 表示保留原文件 */
  track: File | null
  chart: File | null
  bg: File | null
  thumb: Blob | null
  onStage?: (stage: string) => void
}

/**
 * 投稿期内修改自己的作品：只替换选中的文件，路径沿用 `{workId}/固定文件名`。
 *
 * 已有对象用 PUT 覆盖（replaceWorkObject），新路径（bg 换了扩展名）才 upload；
 * 文件先落地再写 works 行 —— 数据库触发器会按新体积 / 类型复核三件套，
 * 写库失败时回滚本次新建的对象。
 */
export async function updateWorkSubmission(input: UpdateWorkInput): Promise<void> {
  const { work, track, chart, bg, thumb } = input
  const stage = input.onStage ?? (() => {})
  const patch: WorkUpdateInput = {
    title: input.title,
    description: input.description,
  }
  if (input.difficulties !== undefined) patch.difficulties = input.difficulties
  const freshPaths: string[] = []
  let stalePath: string | null = null
  let replaced = false

  try {
    if (track) {
      stage('正在校验音频…')
      const trackSha = await sha256Hex(track)
      const duplicate = await findWorkByTrackSha(work.event_id, trackSha).catch(() => null)
      if (duplicate && duplicate.id !== work.id) {
        throw new Error('这首曲子本届已经有人投过，请确认是否重复投稿')
      }

      stage('正在替换 track.mp3…')
      await replaceWorkObject(work.track_path, track, 'audio/mpeg')
      replaced = true
      patch.trackBytes = track.size
      patch.trackSha256 = trackSha
    }

    if (chart) {
      stage('正在替换 maidata.txt…')
      await replaceWorkObject(work.chart_path, chart, 'text/plain')
      replaced = true
      patch.chartBytes = chart.size
    }

    if (bg) {
      const bgExt = bg.name.toLowerCase().endsWith('.png') ? 'png' : 'jpg'
      const bgMime = bgExt === 'png' ? 'image/png' : 'image/jpeg'
      const bgPath = `${work.id}/bg.${bgExt}`

      stage('正在替换背景图…')
      if (bgPath === work.bg_path) {
        await replaceWorkObject(bgPath, bg, bgMime)
        replaced = true
      } else {
        await uploadWorkObject(bgPath, bg, bgMime)
        freshPaths.push(bgPath)
        stalePath = work.bg_path
      }
      patch.bgPath = bgPath
      patch.bgBytes = bg.size
      patch.bgMime = bgMime
    }

    if (thumb) {
      const thumbPath = work.thumb_path ?? `${work.id}/thumb.webp`
      stage('正在替换缩略图…')
      if (work.thumb_path) {
        await replaceWorkObject(thumbPath, thumb, 'image/webp')
      } else {
        await uploadWorkObject(thumbPath, thumb, 'image/webp')
        freshPaths.push(thumbPath)
      }
      patch.thumbPath = thumbPath
    }

    patch.totalBytes =
      (track?.size ?? work.track_bytes) +
      (chart?.size ?? work.chart_bytes) +
      (bg?.size ?? work.bg_bytes)

    stage('正在保存修改…')
    await updateWork(work.id, patch)
  } catch (caught) {
    await removeWorkObjects(freshPaths)
    // 文件已经覆盖但写库失败：尽力把行同步过去，避免体积 / 哈希与对象长期不一致
    if (replaced) await updateWork(work.id, patch).catch(() => {})
    throw caught
  }

  if (stalePath) await removeWorkObjects([stalePath])
}

/** 删除作品要用到的行字段：三件套 + 缩略图路径 */
export type DeletableWork = Pick<
  WorkRecord,
  'id' | 'track_path' | 'chart_path' | 'bg_path' | 'thumb_path'
>

/**
 * 投稿期内删除自己的作品（RLS：works_delete_own_before_close，截止后被库拦下）。
 *
 * 先删行再清理对象：行没了才不会留下「有记录没文件」的坏数据（评分与评论随外键级联删除），
 * 文件清理失败只是留几个孤儿对象，提示用户重试即可。
 */
export async function deleteWorkSubmission(work: DeletableWork): Promise<void> {
  const removed = await deleteWork(work.id)
  if (!removed) {
    throw new Error('没能删除这件作品：投稿期可能已经结束，或者它不是你的作品')
  }

  const paths = [work.track_path, work.chart_path, work.bg_path, work.thumb_path ?? '']
  try {
    await purgeWorkObjects(paths)
  } catch (caught) {
    throw new Error(
      caught instanceof Error
        ? `作品已删除，但${caught.message}，请稍后重试清理`
        : '作品已删除，但文件清理失败',
      { cause: caught },
    )
  }
}
