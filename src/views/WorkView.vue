<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { zipSync, type Zippable } from 'fflate'

import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { cloudbaseConfigError, isCloudBaseConfigured } from '@/lib/cloudbase'
import { useNowClock } from '@/composables/useNowClock'
import { deriveEventState } from '@/lib/eventStatus'
import {
  difficultyLabel,
  parseMaidata,
  pickDifficultyLevels,
  type MaidataMeta,
} from '@/lib/maidata'
import {
  getEventById,
  getProfile,
  getWorkById,
  listWorkComments,
  listWorkRatings,
  saveWorkReview,
  syncWorkDifficulties,
  type EventRecord,
  type ProfileLite,
  type WorkComment,
  type WorkRating,
  type WorkRecord,
} from '@/lib/rdb'
import { formatStars, MAX_POINTS, MAX_STARS, starFill, starTier } from '@/lib/stars'
import { setPageMeta } from '@/lib/seo'
import { createWorkDownloadUrl, createWorkThumbUrls } from '@/lib/storage'
import { deleteWorkSubmission } from '@/lib/submission'
import { formatBytes } from '@/lib/workFiles'
import { useSessionStore } from '@/stores/session'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const { now } = useNowClock()

const work = ref<WorkRecord | null>(null)
const event = ref<EventRecord | null>(null)
const loading = ref(true)
const notFound = ref(false)
const error = ref<string | null>(cloudbaseConfigError?.message ?? null)

const urls = ref<{ track: string | null; chart: string | null; bg: string | null }>({
  track: null,
  chart: null,
  bg: null,
})
const thumbUrl = ref('')
const linkError = ref<string | null>(null)
const meta = ref<MaidataMeta | null>(null)

const zipBusy = ref(false)
const zipError = ref<string | null>(null)

const comments = ref<WorkComment[]>([])
const ratings = ref<WorkRating[]>([])
const extraProfiles = ref<Record<string, ProfileLite>>({})

/** 评价编辑草稿：分值 1–12（6 颗星、半星 = 1 分，点星星改）+ 留言（可选） */
const draftScore = ref(0)
const commentBody = ref('')
const reviewBusy = ref(false)
const reviewError = ref<string | null>(null)

type ReviewEntry = {
  key: string
  name: string
  avatarUrl: string | null
  score: number | null
  body: string | null
  at: string
}

const id = computed(() => String(route.params.id ?? ''))
const isOwner = computed(() => Boolean(session.userId) && work.value?.user_id === session.userId)
/** 个人无名战：隐藏作者署名 */
const anonymousEvent = computed(() => event.value?.format === 'solo_no_name')
/** 投稿期内，谱面作者本人可以修改作品 */
const canEdit = computed(
  () => isOwner.value && Boolean(event.value && deriveEventState(event.value, now.value).canSubmit),
)
/** 评分期为「投稿开始 ～ 评分截止」（FR-5.3） */
const canRateNow = computed(() =>
  Boolean(event.value && deriveEventState(event.value, now.value).canRate),
)
const ratingHint = computed(() => {
  if (!event.value || canRateNow.value) return ''
  return now.value < new Date(event.value.submit_opens_at).getTime() ? '评分尚未开始' : '评分已截止'
})
const myScore = computed(() =>
  Number(ratings.value.find((item) => item.user_id === session.userId)?.score ?? 0),
)
const ratingCount = computed(() => ratings.value.length)
const avgScore = computed(() =>
  ratingCount.value
    ? ratings.value.reduce((sum, item) => sum + Number(item.score), 0) / ratingCount.value
    : 0,
)
const hasAuthorRating = computed(() =>
  Boolean(work.value && ratings.value.some((item) => item.user_id === work.value!.user_id)),
)
const myComment = computed(
  () => comments.value.find((item) => item.user_id === session.userId) ?? null,
)
const hasReviewed = computed(() => myScore.value > 0 || Boolean(myComment.value))
const submitLabel = computed(() => {
  if (reviewBusy.value) return '保存中…'
  return hasReviewed.value ? '更新' : '发表'
})
const canSubmitReview = computed(
  () => canRateNow.value && !reviewBusy.value && draftScore.value >= 1,
)

/** 评价列表：评分与评论按用户合并成一条（有评分无留言也要显示）。 */
const reviews = computed<ReviewEntry[]>(() => {
  const ratingByUser = new Map(ratings.value.map((item) => [item.user_id, item]))
  const entries: ReviewEntry[] = []
  const seen = new Set<string>()

  for (const comment of comments.value) {
    const rating = ratingByUser.get(comment.user_id)
    seen.add(comment.user_id)
    const commentAt = new Date(comment.created_at).getTime()
    const ratingAt = rating ? new Date(rating.updated_at).getTime() : 0
    entries.push({
      key: comment.id,
      name: comment.profiles?.display_name ?? comment.profiles?.github_login ?? '匿名选手',
      avatarUrl: comment.profiles?.avatar_url ?? null,
      score: rating ? Number(rating.score) : null,
      body: comment.body,
      at: ratingAt > commentAt ? rating!.updated_at : comment.created_at,
    })
  }

  for (const rating of ratings.value) {
    if (seen.has(rating.user_id)) continue
    const profile = extraProfiles.value[rating.user_id]
    entries.push({
      key: rating.id,
      name: profile?.display_name ?? profile?.github_login ?? '匿名选手',
      avatarUrl: profile?.avatar_url ?? null,
      score: Number(rating.score),
      body: null,
      at: rating.updated_at,
    })
  }

  return entries.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
})

/** 长楼层折叠（FR-7.3）：超长留言截断、评价列表默认只显示前几条 */
const REVIEW_PREVIEW_COUNT = 5
const REVIEW_BODY_LIMIT = 120

const showAllReviews = ref(false)
const expandedBodies = ref<Record<string, true>>({})

const visibleReviews = computed(() =>
  showAllReviews.value ? reviews.value : reviews.value.slice(0, REVIEW_PREVIEW_COUNT),
)

const hiddenReviewCount = computed(() => Math.max(reviews.value.length - REVIEW_PREVIEW_COUNT, 0))

function isLongBody(body: string): boolean {
  return body.length > REVIEW_BODY_LIMIT
}

function bodyPreview(body: string): string {
  return `${body.slice(0, REVIEW_BODY_LIMIT)}…`
}

function toggleBody(key: string): void {
  const next = { ...expandedBodies.value }
  if (next[key]) delete next[key]
  else next[key] = true
  expandedBodies.value = next
}
/** 标题以 maidata 的 &title（曲名）为准，拿不到才退回库里的 title */
const displayTitle = computed(() => meta.value?.title.trim() || work.value?.title || '')
const coverSrc = computed(() => urls.value.bg ?? thumbUrl.value)
const bgName = computed(() => {
  const name = (work.value?.bg_path ?? '').split('/').pop()
  return name === 'bg.jpg' ? 'bg.jpg' : 'bg.png'
})

function basename(path: string): string {
  return path.split('/').pop() || path
}

function zipName(): string {
  const safe = (displayTitle.value || 'work').replace(/[\\/:*?"<>|]/g, '_').trim() || 'work'
  return `${safe}.zip`
}

async function loadLinks(current: WorkRecord): Promise<void> {
  linkError.value = null
  urls.value = { track: null, chart: null, bg: null }
  if (!session.user) return

  try {
    const [track, chart, bg] = await Promise.all([
      createWorkDownloadUrl(current.track_path, 'track.mp3'),
      createWorkDownloadUrl(current.chart_path, 'maidata.txt'),
      createWorkDownloadUrl(current.bg_path, basename(current.bg_path)),
    ])
    urls.value = { track, chart, bg }
  } catch (caught) {
    linkError.value = `文件暂时无法下载：${caught instanceof Error ? caught.message : '未知错误'}`
  }
}

async function loadThumb(current: WorkRecord): Promise<void> {
  thumbUrl.value = ''
  if (!current.thumb_path) return
  const map = await createWorkThumbUrls([current.thumb_path])
  thumbUrl.value = map[current.thumb_path] ?? ''
}

/** 曲目作者 / 谱面作者 / 难度等元信息来自 maidata.txt，用同一份签名地址取回后解析。 */
async function loadMeta(chartUrl: string, current: WorkRecord): Promise<void> {
  meta.value = null
  try {
    const response = await fetch(chartUrl)
    if (!response.ok) return
    const parsed = parseMaidata(await response.text())
    meta.value =
      parsed.artist || parsed.designers.length || parsed.difficulties.length ? parsed : null

    // 老作品还没把难度落库：解析出来后顺手回填一次（RPC 只在库里为空时生效）
    const levels = pickDifficultyLevels(parsed)
    if (levels && !current.difficulties?.length && session.userId) {
      await syncWorkDifficulties(current.id, levels).catch(() => {})
      current.difficulties = levels
    }
  } catch {
    meta.value = null
  }
}

async function load(currentId: string): Promise<void> {
  if (!isCloudBaseConfigured()) {
    loading.value = false
    return
  }
  if (!currentId) return

  loading.value = true
  notFound.value = false
  error.value = null

  try {
    const found = await getWorkById(currentId)
    if (!found) {
      notFound.value = true
      work.value = null
      return
    }

    work.value = found
    event.value = await getEventById(found.event_id).catch(() => null)
    await Promise.all([loadLinks(found), loadThumb(found)])
    setPageMeta({
      title: found.title,
      description: found.description || (event.value ? `${event.value.title} 参赛作品` : null),
      image: thumbUrl.value || null,
      path: `/works/${found.id}`,
      type: 'article',
    })
    if (session.user) {
      const [commentList, ratingList] = await Promise.all([
        listWorkComments(found.id).catch(() => []),
        listWorkRatings(found.id).catch(() => []),
      ])
      comments.value = commentList
      ratings.value = ratingList
      draftScore.value = Number(
        ratingList.find((item) => item.user_id === session.userId)?.score ?? 0,
      )
      commentBody.value = commentList.find((item) => item.user_id === session.userId)?.body ?? ''
      await loadRaterProfiles(commentList, ratingList)
    } else {
      comments.value = []
      ratings.value = []
    }
    if (urls.value.chart) await loadMeta(urls.value.chart, found)
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '读取作品失败'
  } finally {
    loading.value = false
  }
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`文件下载失败（${response.status}）`)
  return new Uint8Array(await response.arrayBuffer())
}

/** 把三件套打成 zip 下载：zip 内保持三个固定文件名，解压后可直接使用。 */
async function downloadZip(): Promise<void> {
  if (!work.value || zipBusy.value) return

  zipBusy.value = true
  zipError.value = null

  try {
    if (!urls.value.track) await loadLinks(work.value)
    const { track, chart, bg } = urls.value
    if (!track || !chart || !bg) {
      throw new Error(linkError.value ?? '下载链接尚未就绪，请稍后重试')
    }

    const [trackBytes, chartBytes, bgBytes] = await Promise.all([
      fetchBytes(track),
      fetchBytes(chart),
      fetchBytes(bg),
    ])

    const entries: Zippable = {
      'track.mp3': [trackBytes, { level: 0 }],
      'maidata.txt': [chartBytes, { level: 6 }],
      [bgName.value]: [bgBytes, { level: 0 }],
    }
    const zipped = zipSync(entries)

    const href = URL.createObjectURL(new Blob([zipped], { type: 'application/zip' }))
    const anchor = document.createElement('a')
    anchor.href = href
    anchor.download = zipName()
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    setTimeout(() => URL.revokeObjectURL(href), 5000)
  } catch (caught) {
    zipError.value = caught instanceof Error ? caught.message : '打包下载失败，请刷新页面后重试'
  } finally {
    zipBusy.value = false
  }
}

onMounted(() => void load(id.value))
watch([id, () => session.userId], ([value]) => void load(value))

/** 只评星不留言的人没有 profiles 嵌入，单独补一次档案查询。 */
async function loadRaterProfiles(
  commentList: WorkComment[],
  ratingList: WorkRating[],
): Promise<void> {
  const commented = new Set(commentList.map((item) => item.user_id))
  const missing = Array.from(
    new Set(ratingList.map((item) => item.user_id).filter((userId) => !commented.has(userId))),
  )
  if (!missing.length) {
    extraProfiles.value = {}
    return
  }

  const profiles = await Promise.all(missing.map((userId) => getProfile(userId)))
  extraProfiles.value = Object.fromEntries(
    profiles.filter((item): item is ProfileLite => item !== null).map((item) => [item.id, item]),
  )
}

/** 点第 index 颗星（1–6）：点到右半边 = 整颗（2×index 分），左半边 = 半颗（2×index−1 分）；键盘触发算整颗 */
function onStarClick(picked: MouseEvent, index: number): void {
  if (!canRateNow.value || reviewBusy.value) return

  if (picked.detail === 0) {
    draftScore.value = index * 2
    return
  }

  const rect = (picked.currentTarget as HTMLElement).getBoundingClientRect()
  const leftHalf = picked.clientX - rect.left < rect.width / 2
  draftScore.value = leftHalf ? index * 2 - 1 : index * 2
}

async function submitReview(): Promise<void> {
  if (!work.value || !session.userId || !canSubmitReview.value) return

  reviewBusy.value = true
  reviewError.value = null
  try {
    await saveWorkReview({
      workId: work.value.id,
      score: draftScore.value,
      body: commentBody.value.trim() || null,
    })
    const [commentList, ratingList] = await Promise.all([
      listWorkComments(work.value.id).catch(() => []),
      listWorkRatings(work.value.id).catch(() => []),
    ])
    comments.value = commentList
    ratings.value = ratingList
    await loadRaterProfiles(commentList, ratingList)
  } catch (caught) {
    reviewError.value = caught instanceof Error ? caught.message : '保存评价失败'
  } finally {
    reviewBusy.value = false
  }
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

const confirmDeleteOpen = ref(false)
const deleteBusy = ref(false)
const deleteError = ref<string | null>(null)

/** 投稿期内删除自己的作品：删完回会场页（没有活动信息就回我的主页） */
async function confirmDelete(): Promise<void> {
  confirmDeleteOpen.value = false
  const current = work.value
  if (!current) return

  deleteBusy.value = true
  deleteError.value = null
  try {
    await deleteWorkSubmission(current)
    const slug = event.value?.slug
    await router.replace(slug ? `/events/${slug}` : '/me')
  } catch (caught) {
    deleteError.value = caught instanceof Error ? caught.message : '删除作品失败'
  } finally {
    deleteBusy.value = false
  }
}
</script>

<template>
  <p v-if="error" class="notice notice--error" role="status">{{ error }}</p>
  <p v-else-if="loading" class="notice" role="status">正在加载作品…</p>

  <section v-else-if="notFound" class="panel panel--center">
    <h1 class="panel__title">找不到这件作品</h1>
    <p class="panel__text">作品可能已被下架，或链接有误。</p>
    <RouterLink class="btn" to="/events">
      <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M19 12H5" />
        <path d="M12 19l-7-7 7-7" />
      </svg>
      返回活动列表
    </RouterLink>
  </section>

  <section v-else-if="work && !session.user">
    <div v-if="event" class="work-topbar">
      <RouterLink class="btn btn--white" :to="`/events/${event.slug}`">
        <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M19 12H5" />
          <path d="M12 19l-7-7 7-7" />
        </svg>
        返回会场
      </RouterLink>
    </div>
    <div class="panel">
      <h1 class="panel__title">{{ work.title }}</h1>
      <p class="panel__text">作品详情与三件套下载需要登录后查看。</p>
      <div class="action-row">
        <button
          class="btn"
          type="button"
          :disabled="session.pending"
          @click="session.signInWithGitHub()"
        >
          <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
            <path d="M10 17l5-5-5-5" />
            <path d="M15 12H3" />
          </svg>
          使用 GitHub 登录
        </button>
      </div>
    </div>
  </section>

  <template v-else-if="work">
    <div v-if="event" class="work-topbar">
      <RouterLink class="btn btn--white" :to="`/events/${event.slug}`">
        <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M19 12H5" />
          <path d="M12 19l-7-7 7-7" />
        </svg>
        返回会场
      </RouterLink>
    </div>

    <section class="work-hero">
      <div class="work-hero__cover">
        <img v-if="coverSrc" :src="coverSrc" :alt="`${displayTitle} 封面`" fetchpriority="high" />
        <span v-else class="work-hero__cover-fallback">{{ displayTitle.slice(0, 1) }}</span>
      </div>

      <div class="work-hero__body">
        <p class="hero__eyebrow">Chart</p>
        <h1 class="hero__title work-hero__title">{{ displayTitle }}</h1>
        <p v-if="!anonymousEvent && work.author_display" class="hero__lead">
          作者：{{ work.author_display }}
        </p>

        <dl class="work-meta">
          <div v-if="meta?.artist">
            <dt>曲目作者</dt>
            <dd>{{ meta.artist }}</dd>
          </div>
          <div v-if="meta?.designers.length">
            <dt>谱面作者</dt>
            <dd>{{ meta.designers.join(' / ') }}</dd>
          </div>
          <div v-if="meta?.difficulties.length">
            <dt>难度</dt>
            <dd class="work-meta__chips">
              <span
                v-for="item in meta.difficulties"
                :key="item.index"
                class="diff-box"
                :class="`diff-box--${item.index}`"
                :title="`${item.name}${item.level ? ' ' + item.level : ''}`"
              >
                {{
                  item.level
                    ? difficultyLabel(item.index, item.level, meta.difficulties.length)
                    : item.name.slice(0, 1)
                }}
              </span>
            </dd>
          </div>
          <div v-if="meta?.bpm">
            <dt>BPM</dt>
            <dd>{{ meta.bpm }}</dd>
          </div>
          <div>
            <dt>投稿时间</dt>
            <dd>{{ formatDate(work.created_at) }}</dd>
          </div>
        </dl>

        <div v-if="work.status !== 'published'" class="event-hero__status">
          <span class="badge">状态：{{ work.status }}</span>
        </div>

        <p v-if="work.status !== 'published'" class="notice" role="status">
          该作品当前状态为「{{ work.status }}」，仅作者与管理员可见。
          <template v-if="isOwner">下架原因：{{ work.removed_reason || '未填写' }}</template>
        </p>
      </div>
    </section>

    <section v-if="work.description" class="panel">
      <h2 class="panel__title">作品简介</h2>
      <p class="panel__text work-description">{{ work.description }}</p>
    </section>

    <div class="work-actions">
      <RouterLink v-if="canEdit" class="btn btn--gold" :to="`/works/${work.id}/edit`">
        <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
        修改
      </RouterLink>
      <button class="btn" type="button" :disabled="zipBusy" @click="downloadZip">
        <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <path d="M7 10l5 5 5-5" />
          <path d="M12 15V3" />
        </svg>
        {{ zipBusy ? '打包中…' : `下载（${formatBytes(work.total_bytes)}）` }}
      </button>
      <button
        v-if="canEdit"
        class="btn btn--red"
        type="button"
        :disabled="deleteBusy"
        @click="confirmDeleteOpen = true"
      >
        <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 6h18" />
          <path d="M8 6V4h8v2" />
          <path d="M19 6l-1 14H6L5 6" />
          <path d="M10 11v6M14 11v6" />
        </svg>
        删除
      </button>
    </div>

    <p v-if="linkError" class="notice notice--error work-actions__error" role="status">
      {{ linkError }}
    </p>
    <p v-if="zipError" class="notice notice--error work-actions__error" role="status">
      {{ zipError }}
    </p>
    <p v-if="deleteError" class="notice notice--error work-actions__error" role="status">
      {{ deleteError }}
    </p>

    <section class="panel" aria-labelledby="reviews-title">
      <div class="reviews-head">
        <h2 id="reviews-title" class="panel__title">评价（{{ reviews.length }}）</h2>
        <p v-if="ratingCount" class="reviews-head__avg">
          <span class="star-row" :class="`star-row--${starTier(avgScore)}`" aria-hidden="true">
            <span v-for="star in MAX_STARS" :key="star" class="star"
              ><span class="star-fill" :style="{ width: `${starFill(avgScore, star) * 100}%` }"
                >✦</span
              >✦</span
            >
          </span>
          <strong>{{ avgScore.toFixed(2) }}</strong>
          <span>/ {{ MAX_POINTS }} 分</span>
          <span>{{ ratingCount }} 人评分</span>
          <span v-if="hasAuthorRating" class="badge">含作者评分</span>
        </p>
      </div>

      <ul v-if="reviews.length" class="comment-list">
        <li v-for="item in visibleReviews" :key="item.key" class="comment">
          <img
            v-if="item.avatarUrl"
            class="comment__avatar"
            :src="item.avatarUrl"
            alt=""
            loading="lazy"
          />
          <span v-else class="comment__avatar comment__avatar--empty" aria-hidden="true"></span>
          <div class="comment__body">
            <p class="comment__head">
              <span class="comment__name">{{ item.name }}</span>
              <span class="comment__time">{{ formatDate(item.at) }}</span>
            </p>
            <p
              v-if="item.score"
              class="comment__score"
              :class="`comment__score--${starTier(item.score)}`"
            >
              <span
                class="star-row"
                :class="`star-row--${starTier(item.score)}`"
                :aria-label="`${item.score} 分（${formatStars(item.score)} 星）`"
              >
                <span v-for="star in MAX_STARS" :key="star" class="star"
                  ><span
                    class="star-fill"
                    :style="{ width: `${starFill(item.score, star) * 100}%` }"
                    >✦</span
                  >✦</span
                >
              </span>
              <span class="comment__score-num">{{ item.score }} 分</span>
            </p>
            <p v-if="item.body" class="comment__text">
              <template v-if="isLongBody(item.body) && !expandedBodies[item.key]">
                {{ bodyPreview(item.body) }}
              </template>
              <template v-else>{{ item.body }}</template>
              <button
                v-if="isLongBody(item.body)"
                class="comment__more"
                type="button"
                :aria-expanded="Boolean(expandedBodies[item.key])"
                @click="toggleBody(item.key)"
              >
                {{ expandedBodies[item.key] ? '收起' : '展开全文' }}
              </button>
            </p>
          </div>
        </li>
      </ul>
      <p v-else class="panel__text">还没有评价。</p>

      <div v-if="hiddenReviewCount > 0" class="comment-list__more">
        <button class="btn btn--ghost" type="button" @click="showAllReviews = !showAllReviews">
          {{ showAllReviews ? '收起' : `展开其余 ${hiddenReviewCount} 条评价` }}
        </button>
      </div>

      <form class="comment-form" @submit.prevent="submitReview">
        <p class="comment-form__title">我的评价</p>

        <div
          class="rating"
          :class="`rating--${starTier(draftScore)}`"
          role="group"
          aria-label="我的评分"
        >
          <button
            v-for="star in MAX_STARS"
            :key="star"
            class="rating__star"
            type="button"
            :disabled="reviewBusy || !canRateNow"
            :aria-label="`${star} 星（${star * 2} 分）`"
            :aria-pressed="draftScore === star * 2"
            @click="onStarClick($event, star)"
          >
            <span class="star-fill" :style="{ width: `${starFill(draftScore, star) * 100}%` }"
              >✦</span
            >✦
          </button>
          <span class="rating__mine">
            {{
              draftScore
                ? `${draftScore} 分 · ${formatStars(draftScore)} 星`
                : '点击星星选择评分（左半为半星）'
            }}
          </span>
        </div>

        <textarea
          v-model="commentBody"
          class="field__input field__input--area comment-form__input"
          rows="3"
          maxlength="500"
          placeholder="留言（可选）"
          aria-label="留言（可选）"
          :disabled="!canRateNow"
        ></textarea>

        <p v-if="ratingHint" class="comment-form__hint">{{ ratingHint }}</p>
        <p v-if="reviewError" class="notice notice--error" role="status">{{ reviewError }}</p>

        <div class="action-row">
          <button class="btn" type="submit" :disabled="!canSubmitReview">
            <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M22 2L11 13" />
              <path d="M22 2l-7 20-4-9-9-4Z" />
            </svg>
            {{ submitLabel }}
          </button>
        </div>
      </form>
    </section>
  </template>

  <ConfirmDialog
    v-if="confirmDeleteOpen && work"
    :title="`删除《${work.title}》？`"
    message="会连同三件套与缩略图一起删除，已收到的评价也会一并消失，且不可恢复。"
    confirm-label="删除作品"
    danger
    @confirm="confirmDelete"
    @cancel="confirmDeleteOpen = false"
  />
</template>
