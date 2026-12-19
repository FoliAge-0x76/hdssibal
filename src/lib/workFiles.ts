/**
 * 投稿三件套的规则与前端预校验（REQUIREMENTS 6.3、17.3）。
 *
 * 规则与云存储 RLS、works 表 CHECK、guard_works_files 触发器保持一致：
 * 固定文件名 + MIME + 文件头魔数 + maidata.txt 的 UTF-8 编码 + 三件合计 ≤ 10 MB。
 * 前端校验只是第一层；真正的强校验在数据库侧。
 */

export type WorkFileRole = 'track' | 'chart' | 'bg'

export const MAX_TOTAL_BYTES = 10 * 1024 * 1024
export const MAX_FILE_BYTES = 10 * 1024 * 1024
export const MIN_CHART_BYTES = 1024
export const MAX_CHART_BYTES = 2 * 1024 * 1024
export const RECOMMENDED_BG_BYTES = 2 * 1024 * 1024
export const THUMB_MAX_BYTES = 150 * 1024

/** 投稿时勾选的原创与授权声明版本（FR-9.3：版本号随投稿落库，便于事后追溯） */
export const TERMS_VERSION = 'v1.0'

export const FILE_ROLES: WorkFileRole[] = ['track', 'chart', 'bg']

export const FILE_HINTS: Record<
  WorkFileRole,
  { label: string; expected: string; accept: string; hint: string }
> = {
  track: {
    label: '音频',
    expected: 'track.mp3',
    accept: '.mp3,audio/mpeg',
    hint: 'MP3，建议 128–192 kbps',
  },
  chart: {
    label: '谱面',
    expected: 'maidata.txt',
    accept: '.txt,text/plain',
    hint: '纯文本，UTF-8 编码，1 KB – 2 MB',
  },
  bg: {
    label: '背景图',
    expected: 'bg.png / bg.jpg',
    accept: '.png,.jpg,image/png,image/jpeg',
    hint: 'PNG 或 JPEG，建议 16:9、≤ 2 MB',
  },
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`
}

async function readHead(file: File, length = 12): Promise<Uint8Array> {
  const buffer = await file.slice(0, length).arrayBuffer()
  return new Uint8Array(buffer)
}

function looksLikeMp3(head: Uint8Array): boolean {
  // ID3v2 标签
  if (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) return true
  // 裸 MPEG 帧同步：前 11 位全 1
  return head[0] === 0xff && (head[1] & 0xe0) === 0xe0
}

function looksLikePng(head: Uint8Array): boolean {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  return signature.every((byte, index) => head[index] === byte)
}

function looksLikeJpeg(head: Uint8Array): boolean {
  return head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff
}

/**
 * 校验单个文件：文件名 → 体积 → MIME → 文件头（谱面文件额外做 UTF-8 解码）。
 * 通过返回 null，否则返回可直接展示给用户的中文原因。
 */
export async function validateWorkFile(role: WorkFileRole, file: File): Promise<string | null> {
  const lower = file.name.toLowerCase()

  if (role === 'track') {
    if (lower !== 'track.mp3') return '文件名必须是 track.mp3，请重命名后再上传'
    if (file.type && file.type !== 'audio/mpeg' && file.type !== 'audio/mp3') {
      return `track.mp3 的类型是 ${file.type}，不是 MP3（audio/mpeg）`
    }
    if (file.size === 0) return 'track.mp3 是空文件'
    if (file.size > MAX_FILE_BYTES) {
      return `track.mp3 为 ${formatBytes(file.size)}，单个文件不能超过 10 MB`
    }
    const head = await readHead(file)
    if (!looksLikeMp3(head)) return 'track.mp3 不是有效的 MP3 文件（文件头不符）'
    return null
  }

  if (role === 'chart') {
    if (lower !== 'maidata.txt') return '文件名必须是 maidata.txt，请重命名后再上传'
    if (file.type && file.type !== 'text/plain') {
      return `maidata.txt 的类型是 ${file.type}，不是纯文本（text/plain）`
    }
    if (file.size < MIN_CHART_BYTES) {
      return `maidata.txt 只有 ${formatBytes(file.size)}，至少需要 1 KB`
    }
    if (file.size > MAX_CHART_BYTES) {
      return `maidata.txt 为 ${formatBytes(file.size)}，不能超过 2 MB`
    }
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
      if (text.includes('\u0000')) return 'maidata.txt 含有二进制内容，不是文本谱面'
    } catch {
      return '谱面文本不是 UTF-8 编码，请另存为 UTF-8'
    }
    return null
  }

  // bg：只接受 bg.png / bg.jpg，且扩展名、MIME、文件头必须一致
  if (lower !== 'bg.png' && lower !== 'bg.jpg') {
    return '文件名必须是 bg.png 或 bg.jpg，请重命名后再上传'
  }
  const isPng = lower.endsWith('.png')
  const expectedType = isPng ? 'image/png' : 'image/jpeg'
  const typeOk =
    !file.type ||
    file.type === expectedType ||
    (expectedType === 'image/jpeg' && file.type === 'image/jpg')
  if (!typeOk) {
    return `背景图的类型是 ${file.type}，与文件名 ${file.name} 不一致`
  }
  if (file.size === 0) return '背景图是空文件'
  if (file.size > MAX_FILE_BYTES) {
    return `背景图为 ${formatBytes(file.size)}，单个文件不能超过 10 MB`
  }
  const head = await readHead(file)
  if (isPng ? !looksLikePng(head) : !looksLikeJpeg(head)) {
    return `bg 文件不是有效的 ${isPng ? 'PNG' : 'JPEG'} 图片（文件头不符）`
  }
  return null
}

export type WorkFileSet = Partial<Record<WorkFileRole, File | null>>

export function sumBytes(files: WorkFileSet): number {
  return FILE_ROLES.reduce((total, role) => total + (files[role]?.size ?? 0), 0)
}

/** 三件合计是否超限；超限时把三件各自体积和压哪儿写清楚。 */
export function totalError(files: WorkFileSet): string | null {
  const total = sumBytes(files)
  if (total <= MAX_TOTAL_BYTES) return null

  const detail = FILE_ROLES.filter((role) => files[role])
    .map((role) => `${FILE_HINTS[role].expected} ${formatBytes(files[role]!.size)}`)
    .join(' + ')

  return `三件合计 ${formatBytes(total)}（${detail}），超出 ${formatBytes(
    total - MAX_TOTAL_BYTES,
  )}；建议把音频压到 128–192 kbps，背景图压到 2 MB 内`
}

/** 背景图超过建议值时给出非阻断提示。 */
export function bgSizeHint(files: WorkFileSet): string | null {
  const bg = files.bg
  if (!bg || bg.size <= RECOMMENDED_BG_BYTES) return null
  return `背景图 ${formatBytes(bg.size)}，超过建议的 2 MB；作品墙缩略图不受影响，但会占用额度`
}

/** SHA-256（十六进制），用于同届 `track.mp3` 查重。 */
export async function sha256Hex(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

function renderThumb(
  bitmap: ImageBitmap,
  width: number,
  height: number,
  quality: number,
): Promise<Blob | null> {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) return Promise.resolve(null)

  // 居中裁切铺满，保证作品墙卡片比例一致
  const scale = Math.max(width / bitmap.width, height / bitmap.height)
  const drawWidth = bitmap.width * scale
  const drawHeight = bitmap.height * scale
  ctx.drawImage(bitmap, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight)

  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => resolve(blob && blob.type === 'image/webp' ? blob : null),
      'image/webp',
      quality,
    )
  })
}

/**
 * 前端生成列表缩略图（16:9、≤ 150 KB 的 WebP）。
 * 浏览器不支持 WebP 编码时返回 null，此时作品卡片退回占位图。
 */
export async function makeThumbnail(file: File): Promise<Blob | null> {
  if (typeof createImageBitmap !== 'function') return null

  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    try {
      for (const [width, height] of [
        [480, 270],
        [320, 180],
      ] as const) {
        for (const quality of [0.85, 0.7, 0.55, 0.4]) {
          const blob = await renderThumb(bitmap, width, height, quality)
          if (!blob) return null
          if (blob.size <= THUMB_MAX_BYTES) return blob
        }
      }
      return null
    } finally {
      bitmap.close()
    }
  } catch {
    return null
  }
}
