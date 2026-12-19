<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { zipSync, type Zippable } from 'fflate'

import { cloudbaseConfigError, isCloudBaseConfigured } from '@/lib/cloudbase'
import { parseMaidata, type MaidataMeta } from '@/lib/maidata'
import { getEventById, getWorkById, type EventRecord, type WorkRecord } from '@/lib/rdb'
import { createWorkDownloadUrl, createWorkThumbUrls } from '@/lib/storage'
import { formatBytes } from '@/lib/workFiles'
import { useSessionStore } from '@/stores/session'

const route = useRoute()
const session = useSessionStore()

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

const id = computed(() => String(route.params.id ?? ''))
const isOwner = computed(() => Boolean(session.userId) && work.value?.user_id === session.userId)
const coverSrc = computed(() => urls.value.bg ?? thumbUrl.value)
const bgName = computed(() => {
  const name = (work.value?.bg_path ?? '').split('/').pop()
  return name === 'bg.jpg' ? 'bg.jpg' : 'bg.png'
})

function basename(path: string): string {
  return path.split('/').pop() || path
}

function zipName(): string {
  const safe = (work.value?.title ?? 'work').replace(/[\\/:*?"<>|]/g, '_').trim() || 'work'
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
        <img v-if="coverSrc" :src="coverSrc" :alt="`${work.title} 封面`" />
        <span v-else class="work-hero__cover-fallback">{{ work.title.slice(0, 1) }}</span>
      </div>

      <div class="work-hero__body">
        <p class="hero__eyebrow">Chart</p>
        <h1 class="hero__title work-hero__title">{{ work.title }}</h1>
        <p class="hero__lead">作者：{{ work.author_display }}</p>

        <dl v-if="meta" class="work-meta">
          <div v-if="meta.title && meta.title !== work.title">
            <dt>曲名</dt>
            <dd>{{ meta.title }}</dd>
          </div>
          <div v-if="meta.artist">
            <dt>曲目作者</dt>
            <dd>{{ meta.artist }}</dd>
          </div>
          <div v-if="meta.designers.length">
            <dt>谱面作者</dt>
            <dd>{{ meta.designers.join(' / ') }}</dd>
          </div>
          <div v-if="meta.difficulties.length">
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
          <div v-if="meta.bpm">
            <dt>BPM</dt>
            <dd>{{ meta.bpm }}</dd>
          </div>
        </dl>

        <div class="event-hero__status">
          <span class="badge">作品编号 {{ work.id.slice(0, 8) }}</span>
          <span class="badge">投稿于 {{ formatDate(work.created_at) }}</span>
          <span class="badge">三件套合计 {{ formatBytes(work.total_bytes) }}</span>
          <span v-if="work.status !== 'published'" class="badge">状态：{{ work.status }}</span>
        </div>

        <p v-if="work.status !== 'published'" class="notice" role="status">
          该作品当前状态为「{{ work.status }}」，仅作者与管理员可见。
          <template v-if="isOwner">下架原因：{{ work.removed_reason || '未填写' }}</template>
        </p>

        <div v-if="event" class="action-row">
          <RouterLink class="btn btn--ghost" :to="`/events/${event.slug}`">
            返回「{{ event.title }}」会场
          </RouterLink>
        </div>
      </div>
    </section>

    <section v-if="work.description" class="panel">
      <h2 class="panel__title">作品简介</h2>
      <p class="panel__text work-description">{{ work.description }}</p>
    </section>

    <section class="panel work-download" aria-labelledby="download-title">
      <h2 id="download-title" class="panel__title work-download__title">三件套下载</h2>
      <span class="work-download__size">{{ formatBytes(work.total_bytes) }}</span>
      <button class="btn" type="button" :disabled="zipBusy" @click="downloadZip">
        {{ zipBusy ? '…' : '下载' }}
      </button>
      <p v-if="linkError" class="notice notice--error work-download__error" role="status">
        {{ linkError }}
      </p>
      <p v-if="zipError" class="notice notice--error work-download__error" role="status">
        {{ zipError }}
      </p>
    </section>
  </template>
</template>
