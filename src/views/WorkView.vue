<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { zipSync, type Zippable } from 'fflate'

import { cloudbaseConfigError, isCloudBaseConfigured } from '@/lib/cloudbase'
import { useNowClock } from '@/composables/useNowClock'
import { deriveEventState } from '@/lib/eventStatus'
import { parseMaidata, type MaidataMeta } from '@/lib/maidata'
import {
  createWorkComment,
  getEventById,
  getWorkById,
  listWorkComments,
  listWorkRatings,
  saveWorkRating,
  type EventRecord,
  type WorkComment,
  type WorkRating,
  type WorkRecord,
} from '@/lib/rdb'
import { createWorkDownloadUrl, createWorkThumbUrls } from '@/lib/storage'
import { formatBytes } from '@/lib/workFiles'
import { useSessionStore } from '@/stores/session'

const route = useRoute()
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
const commentBody = ref('')
const commentBusy = ref(false)
const commentError = ref<string | null>(null)

const ratings = ref<WorkRating[]>([])
const ratingBusy = ref(false)
const ratingError = ref<string | null>(null)
const RATING_SCORES = [1, 2, 3, 4, 5]

const id = computed(() => String(route.params.id ?? ''))
const isOwner = computed(() => Boolean(session.userId) && work.value?.user_id === session.userId)
/** 个人无名战：隐藏作者署名 */
const anonymousEvent = computed(() => event.value?.format === 'solo_no_name')
/** 投稿期内，谱面作者本人可以修改作品 */
const canEdit = computed(
  () => isOwner.value && Boolean(event.value && deriveEventState(event.value, now.value).canSubmit),
)
/** 评分期为「投稿开始 ～ 评分截止」（FR-5.3） */
const canRateNow = computed(
  () => Boolean(event.value && deriveEventState(event.value, now.value).canRate),
)
const ratingHint = computed(() => {
  if (!event.value || canRateNow.value) return ''
  return now.value < new Date(event.value.submit_opens_at).getTime() ? '评分尚未开始' : '评分已截止'
})
const myScore = computed(
  () => ratings.value.find((item) => item.user_id === session.userId)?.score ?? 0,
)
const ratingCount = computed(() => ratings.value.length)
const avgScore = computed(() =>
  ratingCount.value
    ? ratings.value.reduce((sum, item) => sum + Number(item.score), 0) / ratingCount.value
    : 0,
)
const hasAuthorRating = computed(
  () => Boolean(work.value && ratings.value.some((item) => item.user_id === work.value!.user_id)),
)
/** 标题以 maidata 的 &title（曲名）为准，拿不到才退回库里的 title */
const displayTitle = computed(
  () => meta.value?.title.trim() || work.value?.title || '',
)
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
async function loadMeta(chartUrl: string): Promise<void> {
  meta.value = null
  try {
    const response = await fetch(chartUrl)
    if (!response.ok) return
    const parsed = parseMaidata(await response.text())
    meta.value = parsed.artist || parsed.designers.length || parsed.difficulties.length ? parsed : null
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
    if (session.user) {
      comments.value = await listWorkComments(found.id).catch(() => [])
      ratings.value = await listWorkRatings(found.id).catch(() => [])
    } else {
      comments.value = []
      ratings.value = []
    }
    if (urls.value.chart) await loadMeta(urls.value.chart)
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
    zipError.value =
      caught instanceof Error ? caught.message : '打包下载失败，请刷新页面后重试'
  } finally {
    zipBusy.value = false
  }
}

onMounted(() => void load(id.value))
watch([id, () => session.userId], ([value]) => void load(value))

async function submitComment(): Promise<void> {
  if (!work.value || !session.userId) return
  const body = commentBody.value.trim()
  if (!body) return

  commentBusy.value = true
  commentError.value = null
  try {
    await createWorkComment({ workId: work.value.id, userId: session.userId, body })
    commentBody.value = ''
    comments.value = await listWorkComments(work.value.id)
  } catch (caught) {
    commentError.value = caught instanceof Error ? caught.message : '发表评论失败'
  } finally {
    commentBusy.value = false
  }
}

async function rate(score: number): Promise<void> {
  if (!work.value || !session.userId || ratingBusy.value || !canRateNow.value) return

  ratingBusy.value = true
  ratingError.value = null
  try {
    await saveWorkRating({
      workId: work.value.id,
      eventId: work.value.event_id,
      userId: session.userId,
      score,
    })
    ratings.value = await listWorkRatings(work.value.id)
  } catch (caught) {
    ratingError.value = caught instanceof Error ? caught.message : '评分失败'
  } finally {
    ratingBusy.value = false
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
</script>

<template>
  <p v-if="error" class="notice notice--error" role="status">{{ error }}</p>
  <p v-else-if="loading" class="notice" role="status">正在加载作品…</p>

  <section v-else-if="notFound" class="panel panel--center">
    <h1 class="panel__title">找不到这件作品</h1>
    <p class="panel__text">作品可能已被下架，或链接有误。</p>
    <RouterLink class="btn" to="/events">返回活动列表</RouterLink>
  </section>

  <section v-else-if="work && !session.user" class="panel">
    <h1 class="panel__title">{{ work.title }}</h1>
    <p class="panel__text">作品详情与三件套下载需要登录后查看。</p>
    <div class="action-row">
      <button
        class="btn"
        type="button"
        :disabled="session.pending"
        @click="session.signInWithGitHub()"
      >
        使用 GitHub 登录
      </button>
      <RouterLink v-if="event" class="btn btn--ghost" :to="`/events/${event.slug}`">
        返回会场
      </RouterLink>
    </div>
  </section>

  <template v-else-if="work">
    <section class="work-hero">
      <div class="work-hero__cover">
        <img v-if="coverSrc" :src="coverSrc" :alt="`${displayTitle} 封面`" />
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
                {{ item.level || item.name.slice(0, 1) }}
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

        <div class="rating-block">
          <p class="rating-block__score">
            <template v-if="ratingCount">
              平均分 <strong>{{ avgScore.toFixed(2) }}</strong>
              <span class="rating-block__count">（{{ ratingCount }} 人评分）</span>
              <span v-if="hasAuthorRating" class="badge">含作者评分</span>
            </template>
            <template v-else>暂无评分</template>
          </p>

          <div class="rating" role="group" aria-label="我的评分">
            <button
              v-for="score in RATING_SCORES"
              :key="score"
              class="rating__star"
              :class="{ 'rating__star--on': score <= myScore }"
              type="button"
              :disabled="ratingBusy || !canRateNow"
              :aria-label="`${score} 星`"
              :aria-pressed="score === myScore"
              @click="rate(score)"
            >
              ★
            </button>
            <span class="rating__mine">{{ myScore ? `我的评分：${myScore} 星` : '尚未评分' }}</span>
          </div>

          <p v-if="ratingHint" class="rating-block__hint">{{ ratingHint }}</p>
          <p v-if="ratingError" class="notice notice--error" role="status">{{ ratingError }}</p>
        </div>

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

    <div class="action-row work-actions">
      <RouterLink v-if="event" class="btn btn--ghost" :to="`/events/${event.slug}`">
        返回会场
      </RouterLink>
      <RouterLink v-if="canEdit" class="btn btn--ghost" :to="`/works/${work.id}/edit`">
        修改
      </RouterLink>
      <button class="btn" type="button" :disabled="zipBusy" @click="downloadZip">
        {{ zipBusy ? '…' : '下载' }}
      </button>
      <span class="work-actions__size">（{{ formatBytes(work.total_bytes) }}）</span>
    </div>

    <p v-if="linkError" class="notice notice--error work-actions__error" role="status">
      {{ linkError }}
    </p>
    <p v-if="zipError" class="notice notice--error work-actions__error" role="status">
      {{ zipError }}
    </p>

    <section class="panel" aria-labelledby="comments-title">
      <h2 id="comments-title" class="panel__title">评论区（{{ comments.length }}）</h2>

      <ul v-if="comments.length" class="comment-list">
        <li v-for="item in comments" :key="item.id" class="comment">
          <img
            v-if="item.profiles?.avatar_url"
            class="comment__avatar"
            :src="item.profiles.avatar_url"
            alt=""
            loading="lazy"
          />
          <span v-else class="comment__avatar comment__avatar--empty" aria-hidden="true"></span>
          <div class="comment__body">
            <p class="comment__head">
              <span class="comment__name">
                {{ item.profiles?.display_name ?? item.profiles?.github_login ?? '匿名选手' }}
              </span>
              <span class="comment__time">{{ formatDate(item.created_at) }}</span>
            </p>
            <p class="comment__text">{{ item.body }}</p>
          </div>
        </li>
      </ul>
      <p v-else class="panel__text">还没有评论。</p>

      <form class="comment-form" @submit.prevent="submitComment">
        <label class="field">
          <span class="field__label">发表评论</span>
          <textarea
            v-model="commentBody"
            class="field__input field__input--area"
            rows="3"
            maxlength="500"
            placeholder="说点什么…"
          ></textarea>
          <span class="field__hint">{{ commentBody.length }}/500</span>
        </label>
        <p v-if="commentError" class="notice notice--error" role="status">{{ commentError }}</p>
        <div class="action-row">
          <button
            class="btn"
            type="submit"
            :disabled="commentBusy || !commentBody.trim()"
          >
            {{ commentBusy ? '发表中…' : '发表' }}
          </button>
        </div>
      </form>
    </section>
  </template>
</template>
