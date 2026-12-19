import { createWork, findWorkByTrackSha } from './rdb'
import { removeWorkObjects, uploadWorkObject } from './storage'
import { sha256Hex, sumBytes } from './workFiles'

export type SubmitWorkInput = {
  eventId: string
  userId: string
  title: string
  authorDisplay: string
  description: string | null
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
    })

    return workId
  } catch (caught) {
    await removeWorkObjects(uploaded)
    throw caught
  }
}
