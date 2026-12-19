<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { cloudbaseConfigError, isCloudBaseConfigured } from '@/lib/cloudbase'
import { getEventById, getWorkById, type EventRecord, type WorkRecord } from '@/lib/rdb'
import { createWorkDownloadUrl, getWorkThumbUrl } from '@/lib/storage'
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
const linkError = ref<string | null>(null)

const id = computed(() => String(route.params.id ?? ''))
const isOwner = computed(() => Boolean(session.userId) && work.value?.user_id === session.userId)
const coverSrc = computed(() => urls.value.bg ?? (work.value?.thumb_path ? getWorkThumbUrl(work.value.thumb_path) : ''))
const bgName = computed(() => {
  const path = work.value?.bg_path ?? ''
  return path.split('/').pop() || 'bg.png'
})

function basename(path: string): string {
  return path.split('/').pop() || path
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
    await loadLinks(found)
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '读取作品失败'
  } finally {
    loading.value = false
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
    <section class="event-hero">
      <img
        v-if="coverSrc"
        class="event-hero__cover work-hero__cover"
        :src="coverSrc"
        :alt="`${work.title} 背景图`"
      />
      <p class="hero__eyebrow">Work</p>
      <h1 class="hero__title">{{ work.title }}</h1>
      <p class="hero__lead">作者：{{ work.author_display }}</p>

      <div class="event-hero__status">
        <span class="badge">作品编号 {{ work.id.slice(0, 8) }}</span>
        <span class="badge">投稿于 {{ formatDate(work.created_at) }}</span>
        <span class="badge">三件套合计 {{ formatBytes(work.total_bytes) }}</span>
        <span v-if="work.status !== 'published'" class="badge">状态：{{ work.status }}</span>
      </div>

      <div v-if="event" class="action-row">
        <RouterLink class="btn btn--ghost" :to="`/events/${event.slug}`">
          返回「{{ event.title }}」会场
        </RouterLink>
      </div>
    </section>

    <section v-if="work.description" class="panel">
      <h2 class="panel__title">作品简介</h2>
      <p class="panel__text work-description">{{ work.description }}</p>
    </section>

    <section class="panel" aria-labelledby="download-title">
      <h2 id="download-title" class="panel__title">三件套下载</h2>
      <p class="panel__text">
        下载后请保持三个文件的固定文件名，直接把整包放进音游目录即可；`maidata.txt` 按文件名引用
        `track.mp3` 与 `bg.png` / `bg.jpg`。
      </p>

      <p v-if="linkError" class="notice notice--error" role="status">{{ linkError }}</p>
      <p v-if="work.status !== 'published'" class="notice" role="status">
        该作品当前状态为「{{ work.status }}」，仅作者与管理员可见。
        <template v-if="isOwner">下架原因：{{ work.removed_reason || '未填写' }}</template>
      </p>

      <ul class="download-list">
        <li class="download-item">
          <div>
            <p class="download-item__name">track.mp3</p>
            <p class="download-item__meta">{{ formatBytes(work.track_bytes) }}</p>
          </div>
          <a
            v-if="urls.track"
            class="btn"
            :href="urls.track"
            download="track.mp3"
            target="_blank"
            rel="noopener"
          >
            下载音频
          </a>
          <span v-else class="field__hint">正在生成下载链接…</span>
        </li>

        <li class="download-item">
          <div>
            <p class="download-item__name">maidata.txt</p>
            <p class="download-item__meta">{{ formatBytes(work.chart_bytes) }}</p>
          </div>
          <a
            v-if="urls.chart"
            class="btn"
            :href="urls.chart"
            download="maidata.txt"
            target="_blank"
            rel="noopener"
          >
            下载谱面
          </a>
          <span v-else class="field__hint">正在生成下载链接…</span>
        </li>

        <li class="download-item">
          <div>
            <p class="download-item__name">{{ bgName }}</p>
            <p class="download-item__meta">{{ formatBytes(work.bg_bytes) }}</p>
          </div>
          <a
            v-if="urls.bg"
            class="btn"
            :href="urls.bg"
            :download="bgName"
            target="_blank"
            rel="noopener"
          >
            下载背景图
          </a>
          <span v-else class="field__hint">正在生成下载链接…</span>
        </li>
      </ul>

      <p class="field__hint">下载链接 1 小时内有效；失效后刷新本页即可重新获取。</p>
    </section>
  </template>
</template>
