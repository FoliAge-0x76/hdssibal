/**
 * 页面级 SEO / 社交卡片元信息。
 *
 * 站点是 SPA，每个路由切换后由路由守卫先写一份默认值（见 router/index.ts），
 * 有动态数据（活动标题、作品标题 / 封面）的页面加载完再由视图覆盖。
 * 与 index.html 里的静态默认值保持一致。
 */
export const SITE_NAME = '高清兔子杯 HD Ssibal Cup'
export const SITE_DESCRIPTION =
  '高清兔子杯（HD Ssibal Cup）在线谱面创作赛会场：提交音游谱面作品、公开评分、实时排行榜。'

export type PageMeta = {
  /** 页面标题（不含站点名）；省略时用站点默认标题 */
  title?: string | null
  description?: string | null
  /** 社交卡片配图（活动封面 / 作品封面） */
  image?: string | null
  /** 规范链接路径，默认当前 pathname */
  path?: string | null
  type?: 'website' | 'article'
}

function setMeta(attr: 'name' | 'property', key: string, content: string | null): void {
  const selector = `meta[${attr}="${key}"]`
  const existing = document.head.querySelector<HTMLMetaElement>(selector)

  if (!content) {
    existing?.remove()
    return
  }

  const element = existing ?? document.createElement('meta')
  if (!existing) {
    element.setAttribute(attr, key)
    document.head.appendChild(element)
  }
  element.setAttribute('content', content)
}

function setCanonical(href: string): void {
  let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!link) {
    link = document.createElement('link')
    link.setAttribute('rel', 'canonical')
    document.head.appendChild(link)
  }
  link.setAttribute('href', href)
}

/**
 * 规范链接：站点可能部署在子路径下（GitHub Pages 项目页 /hdssibal/），
 * 调用方传的是路由路径（如 /events/2026-test），这里统一把 BASE_URL 补回去。
 */
function canonicalUrl(path?: string | null): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '')
  const pathname = path ?? window.location.pathname
  const relative = base && pathname.startsWith(base) ? pathname.slice(base.length) : pathname
  return `${window.location.origin}${base}${relative.startsWith('/') ? relative : `/${relative}`}`
}

/** 写入一个页面的 title / description / OpenGraph / Twitter Card / canonical。 */
export function setPageMeta(meta: PageMeta = {}): void {
  const title = meta.title ? `${meta.title} · ${SITE_NAME}` : SITE_NAME
  const description = meta.description?.trim() || SITE_DESCRIPTION
  const image = meta.image?.trim() || null
  const url = canonicalUrl(meta.path)

  document.title = title

  setMeta('name', 'description', description)
  setMeta('property', 'og:site_name', SITE_NAME)
  setMeta('property', 'og:title', title)
  setMeta('property', 'og:description', description)
  setMeta('property', 'og:type', meta.type ?? 'website')
  setMeta('property', 'og:url', url)
  setMeta('property', 'og:image', image)
  setMeta('name', 'twitter:card', image ? 'summary_large_image' : 'summary')
  setMeta('name', 'twitter:title', title)
  setMeta('name', 'twitter:description', description)
  setMeta('name', 'twitter:image', image)
  setCanonical(url)
}

/** 预加载首屏大图（banner / 封面走 CSS background 时用它补齐 LCP 优先级）。 */
const preloaded = new Set<string>()

export function preloadImage(href: string | null | undefined, as: 'image' = 'image'): void {
  const url = href?.trim()
  if (!url || preloaded.has(url)) return
  preloaded.add(url)

  const link = document.createElement('link')
  link.setAttribute('rel', 'preload')
  link.setAttribute('as', as)
  link.setAttribute('href', url)
  link.setAttribute('fetchpriority', 'high')
  document.head.appendChild(link)
}
