import { getCloudBase } from './cloudbase'

/** 赛制枚举，与 events.format 的 CHECK 约束保持一致。 */
export type EventFormat = 'solo_normal' | 'solo_no_name' | 'team'

/** 与 public.events 对齐的字段（见 db/migrations/0001_init.sql、0003）。 */
export type EventRecord = {
  id: string
  slug: string
  title: string
  subtitle: string | null
  summary: string | null
  cover_url: string | null
  rules_md: string | null
  signup_opens_at: string
  submit_opens_at: string
  signup_closes_at: string
  submit_closes_at: string
  rating_closes_at: string
  competition_type: string
  format: EventFormat
  is_invitational: boolean
  invite_accounts: string[]
  owner_id: string | null
  review_status: 'pending' | 'published' | 'rejected' | 'removed'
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

/** 作品完整记录（详情页 / 下载区用）。 */
export type WorkRecord = {
  id: string
  event_id: string
  user_id: string
  title: string
  author_display: string
  track_path: string
  track_bytes: number
  track_sha256: string
  chart_path: string
  chart_bytes: number
  bg_path: string
  bg_bytes: number
  bg_mime: string
  thumb_path: string | null
  total_bytes: number
  description: string | null
  status: 'published' | 'hidden' | 'removed'
  removed_reason: string | null
  terms_version: string
  created_at: string
  updated_at: string
}

export type Registrant = {
  user_id: string
  created_at: string
  profiles: { display_name: string; avatar_url: string | null; github_login: string | null } | null
}

export type WorkComment = {
  id: string
  work_id: string
  user_id: string
  body: string
  hidden: boolean
  created_at: string
  profiles: { display_name: string; avatar_url: string | null; github_login: string | null } | null
}

export type EventRequestKind = 'create' | 'update' | 'delete'

export type EventRequestPayload = {
  slug?: string
  title: string
  subtitle?: string
  cover_url?: string
  rules_md?: string
  signup_opens_at: string
  submit_opens_at: string
  signup_closes_at: string
  submit_closes_at: string
  rating_closes_at: string
  competition_type?: string
  format?: EventFormat
  is_invitational?: boolean
  invite_accounts?: string[]
}

export type EventRequest = {
  id: string
  kind: EventRequestKind
  target_event_id: string | null
  requester_id: string
  payload: EventRequestPayload
  status: 'pending' | 'approved' | 'rejected'
  review_note: string | null
  created_at: string
  reviewed_at: string | null
}

type QueryError = { message?: string } | null

type Result<T> = { data: T | null; error: QueryError }

/**
 * SDK 的链式查询在本项目里只用到这几项。
 * 用最小接口收口，避免把 any 泄漏到业务代码里。
 */
type Chain<T> = {
  select(columns?: string): Chain<T>
  eq(column: string, value: string | number | boolean): Chain<T>
  order(column: string, options?: { ascending?: boolean }): Chain<T>
  limit(count: number): Chain<T>
  insert(row: Record<string, unknown>): Chain<T>
  upsert(row: Record<string, unknown>, options?: { onConflict?: string }): Chain<T>
  update(row: Record<string, unknown>): Chain<T>
  delete(): Chain<T>
  then: Promise<Result<T>>['then']
}

type DbClient = {
  from(table: string): Chain<unknown>
  rpc(fn: string, args?: Record<string, unknown>): Promise<Result<unknown>>
}

function client(): DbClient {
  return getCloudBase().rdb() as unknown as DbClient
}

function toError(action: string, error: QueryError): Error {
  return new Error(`${action}失败：${error?.message ?? '未知错误'}`)
}

const EVENT_COLUMNS = [
  'id',
  'slug',
  'title',
  'subtitle',
  'summary',
  'cover_url',
  'rules_md',
  'signup_opens_at',
  'submit_opens_at',
  'signup_closes_at',
  'submit_closes_at',
  'rating_closes_at',
  'competition_type',
  'format',
  'is_invitational',
  'invite_accounts',
  'owner_id',
  'review_status',
  'created_at',
].join(',')

/** 全部已上架活动，按投稿截止时间倒序（最近的在前）。 */
export async function listEvents(): Promise<EventRecord[]> {
  const { data, error } = (await client()
    .from('events')
    .select(EVENT_COLUMNS)
    .eq('review_status', 'published')
    .order('submit_closes_at', { ascending: false })) as Result<EventRecord[]>

  if (error) throw toError('读取活动列表', error)
  return data ?? []
}

export async function getEventBySlug(slug: string): Promise<EventRecord | null> {
  const { data, error } = (await client()
    .from('events')
    .select(EVENT_COLUMNS)
    .eq('slug', slug)
    .limit(1)) as Result<EventRecord[]>

  if (error) throw toError('读取活动', error)
  return data?.[0] ?? null
}

export async function getEventById(id: string): Promise<EventRecord | null> {
  const { data, error } = (await client()
    .from('events')
    .select(EVENT_COLUMNS)
    .eq('id', id)
    .limit(1)) as Result<EventRecord[]>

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
    .limit(48)) as Result<WorkCard[]>

  if (error) throw toError('读取作品墙', error)
  return data ?? []
}

/** 作品完整记录（详情页、下载区）。匿名只能读到 published，作者能读到自己的全部状态。 */
export async function getWorkById(id: string): Promise<WorkRecord | null> {
  const { data, error } = (await client()
    .from('works')
    .select('*')
    .eq('id', id)
    .limit(1)) as Result<WorkRecord[]>

  if (error) throw toError('读取作品', error)
  return data?.[0] ?? null
}

/** 同届内 track.mp3 查重。查不到或没权限返回 null，最终由唯一约束兜底。 */
export async function findWorkByTrackSha(
  eventId: string,
  sha256: string,
): Promise<{ id: string } | null> {
  const { data } = (await client()
    .from('works')
    .select('id')
    .eq('event_id', eventId)
    .eq('track_sha256', sha256)
    .limit(1)) as Result<{ id: string }[]>

  return data?.[0] ?? null
}

export type NewWorkInput = {
  id: string
  eventId: string
  userId: string
  title: string
  authorDisplay: string
  description: string | null
  trackPath: string
  trackBytes: number
  trackSha256: string
  chartPath: string
  chartBytes: number
  bgPath: string
  bgBytes: number
  bgMime: string
  thumbPath: string | null
  totalBytes: number
  termsVersion: string
}

/**
 * 写入 works 行（status = published）。
 * 数据库触发器会复核三件套对象确实存在且大小 / 类型一致，不满足会直接抛错。
 */
export async function createWork(input: NewWorkInput): Promise<void> {
  const { error } = (await client()
    .from('works')
    .insert({
      id: input.id,
      event_id: input.eventId,
      user_id: input.userId,
      title: input.title,
      author_display: input.authorDisplay,
      track_path: input.trackPath,
      track_bytes: input.trackBytes,
      track_sha256: input.trackSha256,
      chart_path: input.chartPath,
      chart_bytes: input.chartBytes,
      bg_path: input.bgPath,
      bg_bytes: input.bgBytes,
      bg_mime: input.bgMime,
      thumb_path: input.thumbPath,
      total_bytes: input.totalBytes,
      description: input.description,
      status: 'published',
      terms_version: input.termsVersion,
    })) as Result<unknown>

  if (error) {
    const message = error.message ?? ''
    if (message.includes('works_track_sha_unique')) {
      throw new Error('这首曲子本届已经有人投过，请确认是否重复投稿')
    }
    if (message.includes('三件套') || message.includes('10 MB')) {
      throw new Error(message)
    }
    throw toError('提交作品', error)
  }
}

export type WorkUpdateInput = {
  title?: string
  description?: string | null
  trackPath?: string
  trackBytes?: number
  trackSha256?: string
  chartPath?: string
  chartBytes?: number
  bgPath?: string
  bgBytes?: number
  bgMime?: string
  thumbPath?: string | null
  totalBytes?: number
}

/**
 * 修改自己的作品（投稿期内，RLS 限本人）。
 * 触发器会按新的体积 / 类型重新复核三件套对象，所以必须先传完文件再写这里。
 */
export async function updateWork(id: string, patch: WorkUpdateInput): Promise<void> {
  const row: Record<string, unknown> = { updated_at: new Date().toISOString() }
  const map: [keyof WorkUpdateInput, string][] = [
    ['title', 'title'],
    ['description', 'description'],
    ['trackPath', 'track_path'],
    ['trackBytes', 'track_bytes'],
    ['trackSha256', 'track_sha256'],
    ['chartPath', 'chart_path'],
    ['chartBytes', 'chart_bytes'],
    ['bgPath', 'bg_path'],
    ['bgBytes', 'bg_bytes'],
    ['bgMime', 'bg_mime'],
    ['thumbPath', 'thumb_path'],
    ['totalBytes', 'total_bytes'],
  ]
  for (const [key, column] of map) {
    if (patch[key] !== undefined) row[column] = patch[key]
  }

  const { error } = (await client()
    .from('works')
    .update(row)
    .eq('id', id)) as Result<unknown>

  if (error) {
    const message = error.message ?? ''
    if (message.includes('works_track_sha_unique')) {
      throw new Error('这首曲子本届已经有人投过，请确认是否重复投稿')
    }
    if (message.includes('三件套') || message.includes('10 MB')) {
      throw new Error(message)
    }
    throw toError('修改作品', error)
  }
}

/** 是否已报名某届活动。 */
export async function isRegistered(eventId: string, userId: string): Promise<boolean> {
  const { data, error } = (await client()
    .from('registrations')
    .select('user_id')
    .eq('event_id', eventId)
    .eq('user_id', userId)
    .limit(1)) as Result<{ user_id: string }[]>

  if (error) throw toError('读取报名状态', error)
  return Boolean(data?.length)
}

/** 报名某届活动；重复报名视为已成功。报名期外的拦截由数据库 RLS 负责。 */
export async function registerForEvent(eventId: string, userId: string): Promise<void> {
  const { error } = (await client()
    .from('registrations')
    .insert({ event_id: eventId, user_id: userId })) as Result<unknown>

  if (!error) return

  const message = error.message ?? ''
  if (message.includes('duplicate key') || message.includes('registrations_pkey')) return
  throw toError('报名', error)
}

/** 某件作品的评论（按时间正序；RLS 只放行未隐藏的评论，登录用户可读）。 */
export async function listWorkComments(workId: string): Promise<WorkComment[]> {
  const { data, error } = (await client()
    .from('comments')
    .select('id,work_id,user_id,body,hidden,created_at,profiles(display_name,avatar_url,github_login)')
    .eq('work_id', workId)
    .order('created_at', { ascending: true })
    .limit(200)) as Result<WorkComment[]>

  if (error) throw toError('读取评论', error)
  return data ?? []
}

/** 发表评论。只能评论 published 的作品、只能以自己身份发（RLS 强制）。 */
export async function createWorkComment(input: {
  workId: string
  userId: string
  body: string
}): Promise<void> {
  const { error } = (await client()
    .from('comments')
    .insert({
      work_id: input.workId,
      user_id: input.userId,
      body: input.body,
    })) as Result<unknown>

  if (error) throw toError('发表评论', error)
}

/** 已报名用户（含档案信息），用于活动页展示。 */
export async function listRegistrants(eventId: string): Promise<Registrant[]> {
  const { data, error } = (await client()
    .from('registrations')
    .select('user_id,created_at,profiles(display_name,avatar_url,github_login)')
    .eq('event_id', eventId)
    .order('created_at', { ascending: true })
    .limit(200)) as Result<Registrant[]>

  if (error) throw toError('读取报名名单', error)
  return data ?? []
}

/** 首次登录时把 GitHub 资料写进 profiles，作为主催 / 报名展示名。 */
export async function syncProfile(input: {
  id: string
  githubLogin: string | null
  displayName: string
  avatarUrl: string | null
}): Promise<void> {
  const { error } = (await client()
    .from('profiles')
    .upsert(
      {
        id: input.id,
        github_login: input.githubLogin,
        display_name: input.displayName,
        avatar_url: input.avatarUrl,
      },
      { onConflict: 'id' },
    )) as Result<unknown>

  if (error) throw toError('同步用户档案', error)
}

export async function getRole(userId: string): Promise<'user' | 'admin'> {
  if (!userId) return 'user'

  const { data, error } = (await client()
    .from('profiles')
    .select('role')
    .eq('id', userId)
    .limit(1)) as Result<{ role: 'user' | 'admin' }[]>

  if (error) return 'user'
  return data?.[0]?.role ?? 'user'
}

export async function submitEventRequest(input: {
  kind: EventRequestKind
  requesterId: string
  targetEventId?: string | null
  payload: EventRequestPayload
}): Promise<void> {
  const { error } = (await client()
    .from('event_requests')
    .insert({
      kind: input.kind,
      requester_id: input.requesterId,
      target_event_id: input.targetEventId ?? null,
      payload: input.payload,
    })) as Result<unknown>

  if (error) throw toError('提交申请', error)
}

/** 我提交过的申请（用于展示「待审核」状态）。 */
export async function listMyRequests(requesterId: string): Promise<EventRequest[]> {
  const { data, error } = (await client()
    .from('event_requests')
    .select('*')
    .eq('requester_id', requesterId)
    .order('created_at', { ascending: false })
    .limit(20)) as Result<EventRequest[]>

  if (error) throw toError('读取我的申请', error)
  return data ?? []
}

/** 管理员：待审核队列。 */
export async function listPendingRequests(): Promise<EventRequest[]> {
  const { data, error } = (await client()
    .from('event_requests')
    .select('*')
    .eq('status', 'pending')
    .order('created_at', { ascending: true })
    .limit(100)) as Result<EventRequest[]>

  if (error) throw toError('读取待审核申请', error)
  return data ?? []
}

export async function approveEventRequest(requestId: string, note: string): Promise<void> {
  const { error } = await client().rpc('approve_event_request', {
    p_request_id: requestId,
    p_note: note || null,
  })

  if (error) throw toError('通过审核', error)
}

export async function rejectEventRequest(requestId: string, note: string): Promise<void> {
  const { error } = await client().rpc('reject_event_request', {
    p_request_id: requestId,
    p_note: note || '不符合活动要求',
  })

  if (error) throw toError('驳回申请', error)
}
