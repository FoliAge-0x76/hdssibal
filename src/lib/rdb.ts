import { getCloudBase } from './cloudbase'

/** 与 public.events 对齐的字段（见 db/migrations/0001_init.sql）。 */
export type EventRecord = {
  id: string
  slug: string
  title: string
  summary: string | null
  cover_path: string | null
  rules_md: string | null
  signup_opens_at: string
  submit_opens_at: string
  signup_closes_at: string
  submit_closes_at: string
  rating_closes_at: string
  created_at: string
}

/** 作品墙卡片只需要这些字段。 */
export type WorkCard = {
  id: string
  title: string
  author_display: string
  thumb_path: string | null
  bg_path: string
  created_at: string
}

type QueryError = { message?: string } | null

/**
 * SDK 的链式查询在本项目里只用到这几项。
 * 用最小接口收口，避免把 any 泄漏到业务代码里。
 */
type Chain<T> = {
  select(columns?: string): Chain<T>
  eq(column: string, value: string | number | boolean): Chain<T>
  order(column: string, options?: { ascending?: boolean }): Chain<T>
  limit(count: number): Chain<T>
  then: Promise<{ data: T[] | null; error: QueryError }>['then']
}

type DbClient = {
  from(table: string): Chain<unknown>
}

function client(): DbClient {
  return getCloudBase().rdb() as unknown as DbClient
}

function toError(action: string, error: QueryError): Error {
  return new Error(`${action}失败：${error?.message ?? '未知错误'}`)
}

const EVENT_COLUMNS =
  'id,slug,title,summary,cover_path,rules_md,signup_opens_at,submit_opens_at,signup_closes_at,submit_closes_at,rating_closes_at,created_at'

/** 全部活动，按投稿截止时间倒序（最近的在前）。 */
export async function listEvents(): Promise<EventRecord[]> {
  const { data, error } = (await client()
    .from('events')
    .select(EVENT_COLUMNS)
    .order('submit_closes_at', { ascending: false })) as {
    data: EventRecord[] | null
    error: QueryError
  }

  if (error) throw toError('读取活动列表', error)
  return data ?? []
}

export async function getEventBySlug(slug: string): Promise<EventRecord | null> {
  const { data, error } = (await client()
    .from('events')
    .select(EVENT_COLUMNS)
    .eq('slug', slug)
    .limit(1)) as { data: EventRecord[] | null; error: QueryError }

  if (error) throw toError('读取活动', error)
  return data?.[0] ?? null
}

/** 某届的作品墙（访客可读，RLS 只放行 published）。 */
export async function listWorks(eventId: string): Promise<WorkCard[]> {
  const { data, error } = (await client()
    .from('works')
    .select('id,title,author_display,thumb_path,bg_path,created_at')
    .eq('event_id', eventId)
    .eq('status', 'published')
    .order('created_at', { ascending: false })
    .limit(48)) as { data: WorkCard[] | null; error: QueryError }

  if (error) throw toError('读取作品墙', error)
  return data ?? []
}
