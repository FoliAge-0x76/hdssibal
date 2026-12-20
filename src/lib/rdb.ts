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

/** 谱面难度（来自 maidata.txt 的 &lv_N，落在 works.difficulties） */
export type WorkDifficulty = {
  index: number
  level: string
}

/** 作品墙卡片只需要这些字段。 */
export type WorkCard = {
  id: string
  title: string
  author_display: string
  thumb_path: string | null
  bg_path: string
  difficulties: WorkDifficulty[] | null
  created_at: string
}

/** 作品墙排序：new = 投稿时间倒序（默认），score = 平均分降序（未评分的排最后） */
export type WorkWallSort = 'new' | 'score'

/** 作品墙一张卡：卡片字段 + 评分聚合（见 db/migrations/0014_work_wall.sql）。 */
export type WorkWallItem = WorkCard & {
  rating_count: number
  avg_score: number | null
}

export type WorkWallPage = {
  items: WorkWallItem[]
  /** 该届已上架作品总数（翻过最后一页后为空集时回退成 0，调用方保留上一次的值） */
  total: number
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
  difficulties: WorkDifficulty[] | null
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

export type WorkRating = {
  id: string
  work_id: string
  user_id: string
  score: number
  updated_at: string
}

/** 排行榜一行（数据库聚合，匿名也可读，见 db/migrations/0007_leaderboard.sql）。 */
export type LeaderboardRow = {
  work_id: string
  rank_no: number
  rating_count: number
  avg_score: number
  has_author: boolean
}

export type MyRating = {
  id: string
  work_id: string
  event_id: string
  score: number
  updated_at: string
}

export type ProfileLite = {
  id: string
  display_name: string
  avatar_url: string | null
  github_login: string | null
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

/** 控制台：全部活动（含未上架 / 已下架的），用于作品管理、结果导出等筛选。 */
export async function listAllEvents(): Promise<EventRecord[]> {
  const { data, error } = (await client()
    .from('events')
    .select(EVENT_COLUMNS)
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

/** 作品墙一页默认 24 件（REQUIREMENTS 5.3）。 */
export const WORK_WALL_PAGE_SIZE = 24

/**
 * 某届的作品墙（分页 + 排序，匿名可读）。
 * 走 SECURITY DEFINER 的 event_work_wall：评分表只对登录用户开放，
 * 按平均分排序只能由数据库聚合，函数只吐评分数 / 平均分两个聚合值。
 */
export async function listWorkWall(
  eventId: string,
  options: { sort?: WorkWallSort; limit?: number; offset?: number } = {},
): Promise<WorkWallPage> {
  const { data, error } = await client().rpc('event_work_wall', {
    p_event_id: eventId,
    p_sort: options.sort ?? 'new',
    p_limit: options.limit ?? WORK_WALL_PAGE_SIZE,
    p_offset: options.offset ?? 0,
  })
  if (error) throw toError('读取作品墙', error)

  const rows = (data as (WorkWallItem & { total_count: number })[] | null) ?? []
  return {
    items: rows.map((row) => ({
      ...row,
      rating_count: Number(row.rating_count),
      avg_score: row.avg_score === null ? null : Number(row.avg_score),
    })),
    total: rows.length ? Number(rows[0].total_count) : 0,
  }
}

/** 不分页的作品墙（排行榜页要把榜单行映射回作品卡片，一届几十件一次取完）。 */
export async function listWorks(eventId: string): Promise<WorkWallItem[]> {
  const page = await listWorkWall(eventId, { limit: 200 })
  return page.items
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
  difficulties: WorkDifficulty[] | null
}

/**
 * 写入 works 行（status = published）。
 * 数据库触发器会复核三件套对象确实存在且大小 / 类型一致，不满足会直接抛错。
 */
export async function createWork(input: NewWorkInput): Promise<void> {
  const { error } = (await client().from('works').insert({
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
    difficulties: input.difficulties,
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
  difficulties?: WorkDifficulty[] | null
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
    ['difficulties', 'difficulties'],
  ]
  for (const [key, column] of map) {
    if (patch[key] !== undefined) row[column] = patch[key]
  }

  const { error } = (await client().from('works').update(row).eq('id', id)) as Result<unknown>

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

/**
 * 删除自己的作品（RLS：works_delete_own_before_close，投稿截止后拦下来）。
 * 只删 works 行 —— 三件套对象由调用方清理（见 submission.ts 的 deleteWorkSubmission）。
 *
 * RLS 拦下时不会报错、只是删掉 0 行，所以回读被删的 id 判断是否真的删掉了。
 */
export async function deleteWork(id: string): Promise<boolean> {
  const { data, error } = (await client()
    .from('works')
    .delete()
    .eq('id', id)
    .select('id')) as Result<{ id: string }[]>
  if (error) throw toError('删除作品', error)
  return Boolean(data?.length)
}

/**
 * 老作品的一次性回填：详情页解析完 maidata.txt 后，库里还没有难度就顺手写一次。
 * RPC 只在 works.difficulties IS NULL 时生效，写完后再调用是空操作。
 */
export async function syncWorkDifficulties(
  workId: string,
  difficulties: WorkDifficulty[],
): Promise<void> {
  const { error } = await client().rpc('sync_work_difficulties', {
    p_work_id: workId,
    p_difficulties: difficulties,
  })
  if (error) throw toError('同步作品难度', error)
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
    .select(
      'id,work_id,user_id,body,hidden,created_at,profiles(display_name,avatar_url,github_login)',
    )
    .eq('work_id', workId)
    .order('created_at', { ascending: true })
    .limit(200)) as Result<WorkComment[]>

  if (error) throw toError('读取评论', error)
  return data ?? []
}

/** 某件作品的全部评分（登录用户可读，详情页用来算平均分与回显自己的评分）。 */
export async function listWorkRatings(workId: string): Promise<WorkRating[]> {
  const { data, error } = (await client()
    .from('ratings')
    .select('id,work_id,user_id,score,updated_at')
    .eq('work_id', workId)
    .limit(500)) as Result<WorkRating[]>

  if (error) throw toError('读取评分', error)
  return data ?? []
}

/**
 * 提交或修改评分（FR-5.2：一人一作品只有一条）。
 * 写入窗口、作品状态与本人身份由 ratings 的 RLS 强制（评分截止后自动拒绝）。
 */
export async function saveWorkRating(input: {
  workId: string
  eventId: string
  userId: string
  score: number
}): Promise<void> {
  const own = (await client()
    .from('ratings')
    .select('id')
    .eq('work_id', input.workId)
    .eq('user_id', input.userId)
    .limit(1)) as Result<{ id: string }[]>

  if (own.error) throw toError('读取评分', own.error)

  const updatedAt = new Date().toISOString()

  if (own.data?.length) {
    const { error } = (await client()
      .from('ratings')
      .update({ score: input.score, updated_at: updatedAt })
      .eq('work_id', input.workId)
      .eq('user_id', input.userId)) as Result<unknown>
    if (error) throw toError('修改评分', error)
    return
  }

  const { error } = (await client().from('ratings').insert({
    work_id: input.workId,
    event_id: input.eventId,
    user_id: input.userId,
    score: input.score,
  })) as Result<unknown>

  if (!error) return

  if (/duplicate key|unique/i.test(error.message ?? '')) {
    const { error: retryError } = (await client()
      .from('ratings')
      .update({ score: input.score, updated_at: updatedAt })
      .eq('work_id', input.workId)
      .eq('user_id', input.userId)) as Result<unknown>
    if (!retryError) return
    throw toError('修改评分', retryError)
  }
  throw toError('提交评分', error)
}

/**
 * 保存「评分 + 留言」（一人一作品一条评价）。
 * 走数据库 RPC：一个事务里同时写 ratings 与 comments，留言为空表示只评分（清掉自己的留言）。
 */
export async function saveWorkReview(input: {
  workId: string
  score: number
  body: string | null
}): Promise<void> {
  const { error } = await client().rpc('save_work_review', {
    p_work_id: input.workId,
    p_score: input.score,
    p_body: input.body,
  })
  if (error) throw toError('保存评价', error)
}

/** 单个用户档案（只评分没留言的人，评价列表里也要显示头像与昵称）。 */
export async function getProfile(id: string): Promise<ProfileLite | null> {
  const { data, error } = (await client()
    .from('profiles')
    .select('id,display_name,avatar_url,github_login')
    .eq('id', id)
    .limit(1)) as Result<ProfileLite[]>

  if (error) return null
  return data?.[0] ?? null
}

/** 完整档案（个人主页 / 资料编辑）。 */
export type ProfileRecord = {
  id: string
  github_login: string | null
  display_name: string
  avatar_url: string | null
  role: 'user' | 'admin'
  bio: string | null
  banner_url: string | null
  created_at: string
}

export async function getProfileRecord(id: string): Promise<ProfileRecord | null> {
  const { data, error } = (await client()
    .from('profiles')
    .select('id,github_login,display_name,avatar_url,role,bio,banner_url,created_at')
    .eq('id', id)
    .limit(1)) as Result<ProfileRecord[]>

  if (error) throw toError('读取个人资料', error)
  return data?.[0] ?? null
}

export type ProfileUpdateInput = {
  displayName: string
  bio: string | null
  avatarUrl: string | null
  bannerUrl: string | null
}

/** 修改自己的昵称 / 个人介绍 / 头像 / 主页背景图（RLS 限本人）。 */
export async function updateProfile(id: string, patch: ProfileUpdateInput): Promise<void> {
  const { error } = (await client()
    .from('profiles')
    .update({
      display_name: patch.displayName,
      bio: patch.bio,
      avatar_url: patch.avatarUrl,
      banner_url: patch.bannerUrl,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)) as Result<unknown>

  if (error) throw toError('保存个人资料', error)
}

/** 「我的主页」里展示的作品条目（含未上架状态）。 */
export type MyWork = {
  id: string
  event_id: string
  title: string
  description: string | null
  track_path: string
  chart_path: string
  thumb_path: string | null
  bg_path: string
  difficulties: WorkDifficulty[] | null
  status: 'published' | 'hidden' | 'removed'
  created_at: string
}

/** 我投稿过的全部作品（RLS：works_select_own）。 */
export async function listMyWorks(userId: string): Promise<MyWork[]> {
  const { data, error } = (await client()
    .from('works')
    .select(
      'id,event_id,title,description,track_path,chart_path,thumb_path,bg_path,difficulties,status,created_at',
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(100)) as Result<MyWork[]>

  if (error) throw toError('读取我的作品', error)
  return data ?? []
}

/** 某届排行榜（数据库聚合 + 排序，匿名也可读；只含已有评分的作品）。 */
export async function getEventLeaderboard(eventId: string): Promise<LeaderboardRow[]> {
  const { data, error } = await client().rpc('event_leaderboard', { p_event_id: eventId })
  if (error) throw toError('读取排行榜', error)

  const rows = (data as LeaderboardRow[] | null) ?? []
  return rows.map((row) => ({
    ...row,
    rank_no: Number(row.rank_no),
    rating_count: Number(row.rating_count),
    avg_score: Number(row.avg_score),
    has_author: Boolean(row.has_author),
  }))
}

/** 我给过的全部评分（「我的评分」页自己再取作品标题与活动）。 */
export async function listMyRatings(userId: string): Promise<MyRating[]> {
  const { data, error } = (await client()
    .from('ratings')
    .select('id,work_id,event_id,score,updated_at')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false })
    .limit(200)) as Result<MyRating[]>

  if (error) throw toError('读取我的评分', error)
  return data ?? []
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

/**
 * 登录后把 GitHub 资料写进 profiles。
 * 已有档案只同步 GitHub 登录名；展示名与头像以用户自己改过的为准，只在原先为空时补上 GitHub 资料。
 */
export async function syncProfile(input: {
  id: string
  githubLogin: string | null
  displayName: string
  avatarUrl: string | null
}): Promise<void> {
  const existing = (await client()
    .from('profiles')
    .select('id,avatar_url')
    .eq('id', input.id)
    .limit(1)) as Result<{ id: string; avatar_url: string | null }[]>

  if (existing.data && existing.data.length > 0) {
    const row: Record<string, unknown> = {
      github_login: input.githubLogin,
      updated_at: new Date().toISOString(),
    }
    // 头像只在还没有时补 GitHub 头像，避免覆盖用户上传的头像
    if (!existing.data[0].avatar_url && input.avatarUrl) row.avatar_url = input.avatarUrl

    const { error } = (await client()
      .from('profiles')
      .update(row)
      .eq('id', input.id)) as Result<unknown>

    if (error) throw toError('同步用户档案', error)
    return
  }

  const { error } = (await client().from('profiles').insert({
    id: input.id,
    github_login: input.githubLogin,
    display_name: input.displayName,
    avatar_url: input.avatarUrl,
  })) as Result<unknown>

  if (error) {
    // 并发首次登录可能同时插入，退回到只更新 GitHub 字段
    const { error: retryError } = (await client()
      .from('profiles')
      .update({
        github_login: input.githubLogin,
      })
      .eq('id', input.id)) as Result<unknown>
    if (retryError) throw toError('同步用户档案', error)
  }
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

/**
 * 主催（或管理员）直接修改已上架活动的信息（RLS：events_update_owner / events_admin_write）。
 * 赛制（competition_type / format）在该届已有投稿后会被数据库触发器拦下，见 0017。
 */
export async function updateEventDirect(id: string, payload: EventRequestPayload): Promise<void> {
  const { error } = (await client()
    .from('events')
    .update({
      title: payload.title,
      subtitle: payload.subtitle ?? null,
      cover_url: payload.cover_url ?? null,
      rules_md: payload.rules_md ?? null,
      signup_opens_at: payload.signup_opens_at,
      submit_opens_at: payload.submit_opens_at,
      signup_closes_at: payload.signup_closes_at,
      submit_closes_at: payload.submit_closes_at,
      rating_closes_at: payload.rating_closes_at,
      competition_type: payload.competition_type ?? 'chart_creation',
      format: payload.format,
      is_invitational: payload.is_invitational ?? false,
      invite_accounts: payload.invite_accounts ?? [],
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)) as Result<unknown>

  if (error) throw toError('保存活动', error)
}

/** 该届已收到的投稿数（用于锁定赛制：≥1 即锁定，见 0017 的 event_work_count）。 */
export async function getEventWorkCount(eventId: string): Promise<number> {
  const { data, error } = await client().rpc('event_work_count', { p_event_id: eventId })
  if (error) throw toError('读取投稿数量', error)
  return Number(data ?? 0)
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

/* ------------------------------------------------------------------ 控制台 */

/** 控制台：作品（管理员 RLS 可读全部状态）。 */
export type AdminWork = {
  id: string
  event_id: string
  user_id: string
  title: string
  author_display: string
  status: WorkRecord['status']
  removed_reason: string | null
  total_bytes: number
  track_path: string
  chart_path: string
  bg_path: string
  thumb_path: string | null
  created_at: string
  profiles: { display_name: string; github_login: string | null } | null
}

export async function listAdminWorks(eventId?: string | null): Promise<AdminWork[]> {
  const base = client()
    .from('works')
    .select(
      'id,event_id,user_id,title,author_display,status,removed_reason,total_bytes,track_path,chart_path,bg_path,thumb_path,created_at,profiles(display_name,github_login)',
    )
  const scoped = eventId ? base.eq('event_id', eventId) : base
  const { data, error } = (await scoped
    .order('created_at', { ascending: false })
    .limit(200)) as Result<AdminWork[]>

  if (error) throw toError('读取作品列表', error)
  return data ?? []
}

/** 控制台：下架 / 恢复上架 / 删除作品（RPC 内校验管理员并写审计日志）。 */
export async function adminSetWorkStatus(
  workId: string,
  status: WorkRecord['status'],
  reason?: string,
): Promise<void> {
  const trimmed = reason?.trim() ?? ''
  const { error } = await client().rpc('admin_set_work_status', {
    p_work_id: workId,
    p_status: status,
    p_reason: trimmed ? trimmed : null,
  })

  if (error) throw toError('更新作品状态', error)
}

/** 控制台：评论（含被隐藏的，管理员 RLS 可见）。 */
export type AdminComment = {
  id: string
  work_id: string
  user_id: string
  body: string
  hidden: boolean
  created_at: string
  profiles: { display_name: string; github_login: string | null } | null
}

export async function listAdminComments(limit = 100): Promise<AdminComment[]> {
  const { data, error } = (await client()
    .from('comments')
    .select('id,work_id,user_id,body,hidden,created_at,profiles(display_name,github_login)')
    .order('created_at', { ascending: false })
    .limit(limit)) as Result<AdminComment[]>

  if (error) throw toError('读取评论列表', error)
  return data ?? []
}

/** 控制台：隐藏 / 取消隐藏 / 删除评论（RPC 内校验管理员并写审计日志）。 */
export async function adminModerateComment(
  commentId: string,
  action: 'hide' | 'unhide' | 'delete',
  reason?: string,
): Promise<void> {
  const trimmed = reason?.trim() ?? ''
  const { error } = await client().rpc('admin_moderate_comment', {
    p_comment_id: commentId,
    p_action: action,
    p_reason: trimmed ? trimmed : null,
  })

  if (error) throw toError('处理评论', error)
}

/** 控制台：用户档案（含角色）。 */
export type AdminProfile = {
  id: string
  display_name: string
  github_login: string | null
  avatar_url: string | null
  role: 'user' | 'admin'
  created_at: string
}

export async function listAdminProfiles(): Promise<AdminProfile[]> {
  const { data, error } = (await client()
    .from('profiles')
    .select('id,display_name,github_login,avatar_url,role,created_at')
    .order('created_at', { ascending: true })
    .limit(500)) as Result<AdminProfile[]>

  if (error) throw toError('读取用户列表', error)
  return data ?? []
}

/** 控制台：授予 / 撤销管理员（RPC 内校验管理员、禁止改自己并写审计日志）。 */
export async function adminSetRole(
  userId: string,
  role: 'user' | 'admin',
  reason?: string,
): Promise<void> {
  const trimmed = reason?.trim() ?? ''
  const { error } = await client().rpc('admin_set_role', {
    p_user_id: userId,
    p_role: role,
    p_reason: trimmed ? trimmed : null,
  })

  if (error) throw toError('修改角色', error)
}

/** 控制台：审计日志（管理员 RLS 可读）。 */
export type AuditLogRecord = {
  id: string
  actor_id: string | null
  action: string
  target_type: string | null
  target_id: string | null
  details: unknown
  reason: string | null
  created_at: string
  profiles: { display_name: string; github_login: string | null } | null
}

export async function listAuditLogs(limit = 60): Promise<AuditLogRecord[]> {
  const { data, error } = (await client()
    .from('audit_logs')
    .select(
      'id,actor_id,action,target_type,target_id,details,reason,created_at,profiles(display_name,github_login)',
    )
    .order('created_at', { ascending: false })
    .limit(limit)) as Result<AuditLogRecord[]>

  if (error) throw toError('读取审计日志', error)
  return data ?? []
}

/** 控制台：存储巡检记录（云函数 works-audit 定时写入，管理员 RLS 可读）。 */
export type StorageAuditDetail = {
  graceHours?: number
  alertBytes?: number
  dryRun?: boolean
  orphanPaths?: string[]
  missingPaths?: string[]
}

export type StorageAudit = {
  id: string
  ran_at: string
  bucket: string
  object_count: number
  total_bytes: number
  tracked_count: number
  orphan_count: number
  orphan_bytes: number
  orphan_deleted: number
  missing_count: number
  over_threshold: boolean
  detail: StorageAuditDetail | null
}

export async function listStorageAudits(limit = 12): Promise<StorageAudit[]> {
  const { data, error } = (await client()
    .from('storage_audits')
    .select(
      'id,ran_at,bucket,object_count,total_bytes,tracked_count,orphan_count,orphan_bytes,orphan_deleted,missing_count,over_threshold,detail',
    )
    .order('ran_at', { ascending: false })
    .limit(limit)) as Result<StorageAudit[]>

  if (error) throw toError('读取存储巡检记录', error)
  return (data ?? []).map((row) => ({
    ...row,
    object_count: Number(row.object_count),
    total_bytes: Number(row.total_bytes),
    tracked_count: Number(row.tracked_count),
    orphan_count: Number(row.orphan_count),
    orphan_bytes: Number(row.orphan_bytes),
    orphan_deleted: Number(row.orphan_deleted),
    missing_count: Number(row.missing_count),
  }))
}
