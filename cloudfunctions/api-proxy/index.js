/**
 * api-proxy —— 给「前端不在 CloudBase 安全域名白名单里」的场景做 CORS 反向代理。
 *
 * 背景：静态站在 GitHub Pages（https://foliage-0x76.github.io/hdssibal/），
 * 而 CloudBase 体验版套餐不允许把第三方域名加进「安全来源」，浏览器直连网关会被 CORS 拦。
 * 前端用 SDK 的 registerEndPointWithKey 把 GATEWAY / CLOUD_API 指向这里，
 * 本函数把请求原样转发到 CloudBase 网关，并补上 CORS 响应头。
 *
 * 注意：
 *   - 只转发必要请求头（剥掉 Origin / Referer / Cookie，免得网关当成浏览器请求）；
 *   - 不记录日志、不缓存内容；
 *   - 权限仍由 CloudBase 的 JWT + RLS 决定，这里不做任何鉴权；
 *   - 环境变量：UPSTREAM（CloudBase 网关根地址）、ALLOWED_ORIGINS（逗号分隔的允许来源）。
 */

const UPSTREAM = (process.env.UPSTREAM || '').replace(/\/+$/, '')
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean)

const DROP_REQUEST_HEADERS = new Set([
  'host',
  'connection',
  'content-length',
  'accept-encoding',
  'origin',
  'referer',
  'cookie',
  'sec-fetch-mode',
  'sec-fetch-site',
  'sec-fetch-dest',
  'sec-ch-ua',
  'sec-ch-ua-mobile',
  'sec-ch-ua-platform',
])

const DROP_RESPONSE_HEADERS = new Set([
  'content-encoding',
  'content-length',
  'transfer-encoding',
  'connection',
  'content-disposition',
  'access-control-allow-origin',
  'access-control-allow-credentials',
  'access-control-allow-headers',
  'access-control-allow-methods',
])

function headerValue(headers, name) {
  if (!headers) return undefined
  const target = name.toLowerCase()
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) return value
  }
  return undefined
}

function corsHeaders(origin, requestedHeaders) {
  const allowed =
    Boolean(origin) && (ALLOWED_ORIGINS.length === 0 || ALLOWED_ORIGINS.includes(origin))
  const headers = { vary: 'Origin' }
  if (!allowed) return headers

  headers['access-control-allow-origin'] = origin
  headers['access-control-allow-credentials'] = 'true'
  headers['access-control-allow-methods'] = 'GET,POST,PUT,PATCH,DELETE,HEAD,OPTIONS'
  headers['access-control-allow-headers'] =
    requestedHeaders ||
    'Origin,Accept,Content-Type,Authorization,apikey,x-device-id,x-sdk-version,x-tcb-source'
  headers['access-control-max-age'] = '600'
  return headers
}

function buildQuery(query) {
  if (!query) return ''
  if (typeof query === 'string') return query ? `?${query}` : ''

  const parts = []
  for (const [key, value] of Object.entries(query)) {
    if (value == null) continue
    const values = Array.isArray(value) ? value : [value]
    for (const item of values) {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(item))}`)
    }
  }
  return parts.length ? `?${parts.join('&')}` : ''
}

exports.main = async (event) => {
  const method = String(event?.httpMethod || 'GET').toUpperCase()
  const origin = headerValue(event?.headers, 'origin')
  const cors = corsHeaders(origin, headerValue(event?.headers, 'access-control-request-headers'))

  if (method === 'OPTIONS') {
    return { isBase64Encoded: false, statusCode: 204, headers: cors, body: '' }
  }

  if (!UPSTREAM) {
    return {
      isBase64Encoded: false,
      statusCode: 500,
      headers: { ...cors, 'content-type': 'application/json' },
      body: JSON.stringify({ error: 'api-proxy 未配置 UPSTREAM' }),
    }
  }

  const rawPath = String(event?.path || '/')
  const path = rawPath.startsWith('/') ? rawPath : `/${rawPath}`
  const url = `${UPSTREAM}${path}${buildQuery(event?.queryStringParameters)}`

  const headers = {}
  for (const [key, value] of Object.entries(event?.headers || {})) {
    if (!DROP_REQUEST_HEADERS.has(key.toLowerCase()) && value != null) headers[key] = value
  }
  headers['accept-encoding'] = 'identity'

  let body
  if (method !== 'GET' && method !== 'HEAD' && event?.body != null) {
    body = event.isBase64Encoded ? Buffer.from(event.body, 'base64') : event.body
  }

  let upstream
  try {
    upstream = await fetch(url, { method, headers, body })
  } catch (caught) {
    return {
      isBase64Encoded: false,
      statusCode: 502,
      headers: { ...cors, 'content-type': 'application/json' },
      body: JSON.stringify({
        error: 'upstream fetch failed',
        detail: String(caught?.message ?? caught),
      }),
    }
  }

  const responseHeaders = { ...cors }
  upstream.headers.forEach((value, key) => {
    if (!DROP_RESPONSE_HEADERS.has(key.toLowerCase())) responseHeaders[key] = value
  })

  const contentType = (upstream.headers.get('content-type') || '').toLowerCase()
  const isText =
    !contentType ||
    contentType.startsWith('text/') ||
    contentType.includes('json') ||
    contentType.includes('xml') ||
    contentType.includes('javascript')

  if (isText) {
    return {
      isBase64Encoded: false,
      statusCode: upstream.status,
      headers: responseHeaders,
      body: await upstream.text(),
    }
  }

  // 二进制（mp3 / png / webp …）：SCF 的返回值必须是字符串，用 base64 传回去。
  // ⚠️ SCF 事件/返回有约 6 MB 上限，所以单文件超过 4 MB 时走代理会失败（见 DEVELOPMENT 5.4）。
  const buffer = Buffer.from(await upstream.arrayBuffer())
  return {
    isBase64Encoded: true,
    statusCode: upstream.status,
    headers: responseHeaders,
    body: buffer.toString('base64'),
  }
}
