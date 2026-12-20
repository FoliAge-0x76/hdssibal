'use strict'

/**
 * works-audit：云存储对账与孤儿文件巡检（REQUIREMENTS 10.6 / 12.8）。
 *
 * 由 SCF 定时触发器每周跑一次（定时触发器里的 7 段 cron `0 0 3 * * 1 *`）。
 * 做的事：
 *   1. 列出 `works` 桶里的全部对象（分页 cursor）；
 *   2. 读 works 表里所有行引用的路径（track / chart / bg / thumb）；
 *   3. 算出「无主对象」（桶里有、表里没引用）与「缺失对象」（表里引用、桶里没有）；
 *   4. 无主对象里超过宽限期（默认 24 小时，避免误删刚上传、还没落库的投稿）的直接删掉；
 *   5. 把这次巡检结果写进 public.storage_audits（控制台「存储巡检」页签读它）；
 *   6. 总占用超过阈值（默认 10 GiB）时在日志里告警，并把 over_threshold 标成 true。
 *
 * 环境变量（在云函数配置里设置，不写进仓库）：
 *   TCB_ENV_ID           CloudBase 环境 ID
 *   AUDIT_API_KEY        API Key（service_role，绕过 RLS）；只允许放在服务端
 *   AUDIT_BUCKET         默认 works
 *   ORPHAN_GRACE_HOURS   无主对象的宽限期，默认 24
 *   ALERT_TOTAL_BYTES    总量告警阈值，默认 10737418240（10 GiB）
 *   DRY_RUN              true 时只报告不删对象
 *
 * 只依赖 Node 20 自带 fetch，不需要第三方包。
 */

const ENV_ID = process.env.TCB_ENV_ID || ''
const API_KEY = process.env.AUDIT_API_KEY || ''
const BUCKET = process.env.AUDIT_BUCKET || 'works'
const GRACE_HOURS = Number(process.env.ORPHAN_GRACE_HOURS || 24)
const ALERT_BYTES = Number(process.env.ALERT_TOTAL_BYTES || 10 * 1024 * 1024 * 1024)
const DRY_RUN = String(process.env.DRY_RUN || 'false').toLowerCase() === 'true'

const GATEWAY = `https://${ENV_ID}.api.tcloudbasegateway.com`
const LIST_PAGE = 200
const WORKS_PAGE = 1000
const DELETE_CHUNK = 100
const DETAIL_SAMPLE = 50

async function api(path, init = {}) {
  const res = await fetch(`${GATEWAY}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  })
  const text = await res.text()
  if (!res.ok) {
    throw new Error(`${init.method || 'GET'} ${path} 失败（${res.status}）：${text.slice(0, 300)}`)
  }
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

/** `POST /v1/storages/object/list/<bucket>`，用 nextCursor 翻页直到 hasNext=false */
async function listObjects() {
  const objects = []
  let cursor
  for (let guard = 0; guard < 500; guard += 1) {
    const page = await api(`/v1/storages/object/list/${BUCKET}`, {
      method: 'POST',
      body: cursor ? { prefix: '', limit: LIST_PAGE, cursor } : { prefix: '', limit: LIST_PAGE },
    })
    objects.push(...((page && page.objects) || []))
    if (!page || !page.hasNext || !page.nextCursor) break
    cursor = page.nextCursor
  }
  return objects
}

/** 读 works 表的全部文件路径（含 hidden / removed 的作品：它们的对象还在就不算孤儿） */
async function listWorksRows() {
  const rows = []
  for (let offset = 0; offset < 100000; offset += WORKS_PAGE) {
    const query = `select=track_path,chart_path,bg_path,thumb_path&limit=${WORKS_PAGE}&offset=${offset}`
    const chunk = await api(`/v1/rdb/rest/works?${query}`, { method: 'GET' })
    if (!Array.isArray(chunk)) throw new Error('读取 works 失败：返回不是数组')
    rows.push(...chunk)
    if (chunk.length < WORKS_PAGE) break
  }
  return rows
}

/** `DELETE /v1/storages/object/<bucket>`，每次最多 100 个前缀 */
async function deleteObjects(paths) {
  let deleted = 0
  for (let i = 0; i < paths.length; i += DELETE_CHUNK) {
    const chunk = paths.slice(i, i + DELETE_CHUNK)
    await api(`/v1/storages/object/${BUCKET}`, { method: 'DELETE', body: { prefixes: chunk } })
    deleted += chunk.length
  }
  return deleted
}

function sizeOf(object) {
  const meta = object.metadata || {}
  return Number(meta.size ?? meta.contentLength ?? 0) || 0
}

exports.main = async () => {
  if (!ENV_ID || !API_KEY) {
    throw new Error('缺少环境变量 TCB_ENV_ID / AUDIT_API_KEY')
  }

  const startedAt = Date.now()
  const objects = await listObjects()
  const workRows = await listWorksRows()

  const referenced = new Set()
  for (const row of workRows) {
    for (const key of ['track_path', 'chart_path', 'bg_path', 'thumb_path']) {
      if (row[key]) referenced.add(row[key])
    }
  }

  const objectNames = new Set(objects.map((item) => item.name))
  const graceMs = GRACE_HOURS * 60 * 60 * 1000
  const now = Date.now()

  let totalBytes = 0
  let orphanBytes = 0
  const orphanPaths = []
  const stalePaths = []

  for (const object of objects) {
    const size = sizeOf(object)
    totalBytes += size
    if (referenced.has(object.name)) continue
    orphanBytes += size
    orphanPaths.push(object.name)
    const created = new Date(object.created_at).getTime()
    if (Number.isFinite(created) && now - created >= graceMs) stalePaths.push(object.name)
  }

  const missingPaths = [...referenced].filter((path) => !objectNames.has(path))
  const deleted = DRY_RUN || !stalePaths.length ? 0 : await deleteObjects(stalePaths)
  const overThreshold = totalBytes > ALERT_BYTES

  const audit = {
    bucket: BUCKET,
    object_count: objects.length,
    total_bytes: totalBytes,
    tracked_count: referenced.size,
    orphan_count: orphanPaths.length,
    orphan_bytes: orphanBytes,
    orphan_deleted: deleted,
    missing_count: missingPaths.length,
    over_threshold: overThreshold,
    detail: {
      graceHours: GRACE_HOURS,
      alertBytes: ALERT_BYTES,
      dryRun: DRY_RUN,
      orphanPaths: orphanPaths.slice(0, DETAIL_SAMPLE),
      missingPaths: missingPaths.slice(0, DETAIL_SAMPLE),
    },
  }

  await api('/v1/rdb/rest/storage_audits', { method: 'POST', body: audit })

  const summary = { ok: true, durationMs: Date.now() - startedAt, ...audit }
  delete summary.detail
  console.log('[works-audit]', JSON.stringify(summary))
  if (overThreshold) {
    console.warn(
      `[works-audit] 告警：works 桶总占用 ${totalBytes} 字节超过阈值 ${ALERT_BYTES}，请到控制台用量页查看`,
    )
  }
  return summary
}
