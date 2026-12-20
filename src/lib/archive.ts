import { deriveEventState } from './eventStatus'
import { listWorkWall, type EventRecord } from './rdb'

/** 往届赛果一条：一届已结束活动 + 作品数 + 冠军作品（无人评分为 null） */
export type ArchiveEntry = {
  event: EventRecord
  workCount: number
  champion: { id: string; title: string; avg_score: number } | null
}

/** 已结束的活动，按评分截止时间倒序（最近结束的排最前）。 */
export function pickEndedEvents(events: EventRecord[], now: number): EventRecord[] {
  return events
    .filter((event) => deriveEventState(event, now).key === 'ended')
    .sort((a, b) => new Date(b.rating_closes_at).getTime() - new Date(a.rating_closes_at).getTime())
}

/**
 * 给已结束的活动补上作品数与冠军作品（首页「往届赛果」与 `/archive` 共用）。
 * 冠军 = 该届作品墙按平均分排序的第一件；没人评分就没有冠军。
 */
export async function buildArchiveEntries(
  ended: EventRecord[],
  limit?: number,
): Promise<ArchiveEntry[]> {
  const picked = typeof limit === 'number' ? ended.slice(0, limit) : ended
  return Promise.all(
    picked.map(async (event) => {
      const page = await listWorkWall(event.id, { sort: 'score', limit: 1 }).catch(() => null)
      const top = page?.items[0]
      return {
        event,
        workCount: page?.total ?? 0,
        champion: top && top.avg_score !== null ? { ...top, avg_score: top.avg_score } : null,
      }
    }),
  )
}
