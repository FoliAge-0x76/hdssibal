<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'

import ConfirmDialog from '@/components/ConfirmDialog.vue'

import {
  adminSetWorkStatus,
  listAdminWorks,
  listAllEvents,
  type AdminWork,
  type EventRecord,
} from '@/lib/rdb'
import { purgeWorkObjects } from '@/lib/storage'
import { useSessionStore } from '@/stores/session'

type WorkStatus = AdminWork['status']

const STATUS_LABEL: Record<WorkStatus, string> = {
  published: '已上架',
  hidden: '已下架',
  removed: '已删除',
}

const STATUS_TONE: Record<WorkStatus, string> = {
  published: 'event-state--live',
  hidden: 'event-state--soon',
  removed: 'event-state--done',
}

const session = useSessionStore()

const works = ref<AdminWork[]>([])
const events = ref<EventRecord[]>([])
const loading = ref(true)
const loadError = ref<string | null>(null)
const actionError = ref<string | null>(null)
const busyId = ref<string | null>(null)
const confirmWork = ref<AdminWork | null>(null)
const reasons = ref<Record<string, string>>({})
const eventFilter = ref('all')
const statusFilter = ref<'all' | WorkStatus>('all')
const keyword = ref('')

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    const [workList, eventList] = await Promise.all([listAdminWorks(), listAllEvents()])
    works.value = workList
    events.value = eventList
  } catch (caught) {
    loadError.value = caught instanceof Error ? caught.message : '读取作品列表失败'
  } finally {
    loading.value = false
  }
}

let loaded = false
watch(
  () => [session.isAdmin, session.initializing] as const,
  ([isAdmin, initializing]) => {
    if (initializing) return
    if (!isAdmin) {
      loading.value = false
      return
    }
    if (loaded) return
    loaded = true
    void load()
  },
  { immediate: true },
)

const eventTitle = computed(() => {
  const map: Record<string, string> = {}
  for (const item of events.value) map[item.id] = item.title
  return map
})

const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  return works.value.filter((work) => {
    if (eventFilter.value !== 'all' && work.event_id !== eventFilter.value) return false
    if (statusFilter.value !== 'all' && work.status !== statusFilter.value) return false
    if (!kw) return true
    const hay = [
      work.title,
      work.author_display,
      work.profiles?.display_name ?? '',
      work.profiles?.github_login ?? '',
    ]
      .join(' ')
      .toLowerCase()
    return hay.includes(kw)
  })
})

const totalBytes = computed(() => filtered.value.reduce((sum, work) => sum + work.total_bytes, 0))

function formatBytes(value: number): string {
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(2)} MB`
  return `${(value / 1024).toFixed(0)} KB`
}

function formatTime(value: string): string {
  return new Date(value).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

async function hide(work: AdminWork): Promise<void> {
  const reason = (reasons.value[work.id] ?? '').trim()
  if (!reason) {
    actionError.value = '下架作品必须填写原因'
    return
  }

  busyId.value = work.id
  actionError.value = null
  try {
    await adminSetWorkStatus(work.id, 'hidden', reason)
    await load()
  } catch (caught) {
    actionError.value = caught instanceof Error ? caught.message : '下架作品失败'
  } finally {
    busyId.value = null
  }
}

async function restore(work: AdminWork): Promise<void> {
  busyId.value = work.id
  actionError.value = null
  try {
    await adminSetWorkStatus(work.id, 'published')
    await load()
  } catch (caught) {
    actionError.value = caught instanceof Error ? caught.message : '恢复上架失败'
  } finally {
    busyId.value = null
  }
}

async function remove(work: AdminWork): Promise<void> {
  const reason = (reasons.value[work.id] ?? '').trim()
  if (!reason) {
    actionError.value = '删除作品必须填写原因'
    return
  }

  busyId.value = work.id
  actionError.value = null
  try {
    await adminSetWorkStatus(work.id, 'removed', reason)
    try {
      await purgeWorkObjects([
        work.track_path,
        work.chart_path,
        work.bg_path,
        work.thumb_path ?? '',
      ])
    } catch (caught) {
      actionError.value =
        caught instanceof Error
          ? `作品已标记删除，但${caught.message}，请稍后重试清理`
          : '作品已标记删除，但文件清理失败'
    }
    await load()
  } catch (caught) {
    actionError.value = caught instanceof Error ? caught.message : '删除作品失败'
  } finally {
    busyId.value = null
  }
}

function askRemove(work: AdminWork): void {
  const reason = (reasons.value[work.id] ?? '').trim()
  if (!reason) {
    actionError.value = '删除作品必须填写原因'
    return
  }
  confirmWork.value = work
}

function confirmRemove(): void {
  const work = confirmWork.value
  confirmWork.value = null
  if (work) void remove(work)
}
</script>

<template>
  <p v-if="loadError" class="notice notice--error" role="status">{{ loadError }}</p>
  <p v-else-if="loading" class="notice" role="status">正在加载作品列表…</p>

  <template v-else>
    <p v-if="actionError" class="notice notice--error" role="status">{{ actionError }}</p>

    <div class="admin-toolbar">
      <label class="field admin-toolbar__field">
        <span class="field__label">活动</span>
        <select v-model="eventFilter" class="field__input">
          <option value="all">全部活动</option>
          <option v-for="item in events" :key="item.id" :value="item.id">{{ item.title }}</option>
        </select>
      </label>

      <label class="field admin-toolbar__field">
        <span class="field__label">状态</span>
        <select v-model="statusFilter" class="field__input">
          <option value="all">全部状态</option>
          <option value="published">已上架</option>
          <option value="hidden">已下架</option>
          <option value="removed">已删除</option>
        </select>
      </label>

      <label class="field admin-toolbar__field admin-toolbar__field--grow">
        <span class="field__label">搜索</span>
        <input
          v-model="keyword"
          class="field__input"
          type="search"
          placeholder="作品标题 / 作者 / GitHub 用户名"
        />
      </label>
    </div>

    <p class="admin-summary">
      共 {{ filtered.length }} 件作品，三件套合计 {{ formatBytes(totalBytes) }}
    </p>

    <p v-if="!filtered.length" class="panel panel--muted panel__text">没有符合条件的作品。</p>

    <section v-else class="review-list" aria-label="作品列表">
      <article v-for="work in filtered" :key="work.id" class="panel">
        <div class="review-head">
          <span class="event-state" :class="STATUS_TONE[work.status]">
            {{ STATUS_LABEL[work.status] }}
          </span>
          <span class="review-head__time">{{ formatTime(work.created_at) }}</span>
          <span class="review-head__time">{{ formatBytes(work.total_bytes) }}</span>
          <span class="review-head__time">{{ eventTitle[work.event_id] ?? '未知活动' }}</span>
        </div>

        <h2 class="panel__title">
          <RouterLink :to="`/works/${work.id}`">{{ work.title }}</RouterLink>
        </h2>

        <p class="panel__text">
          作者：{{ work.profiles?.display_name ?? work.author_display }}
          <template v-if="work.profiles?.github_login">
            （@{{ work.profiles.github_login }}）
          </template>
          · UID {{ work.user_id }}
        </p>

        <p v-if="work.removed_reason" class="panel__text">处理原因：{{ work.removed_reason }}</p>

        <label class="field">
          <span class="field__label">处理原因</span>
          <input
            v-model="reasons[work.id]"
            class="field__input"
            type="text"
            placeholder="下架 / 删除时必填，会写入审计日志"
          />
        </label>

        <div class="action-row">
          <button
            v-if="work.status === 'published'"
            class="btn btn--ghost"
            type="button"
            :disabled="busyId === work.id"
            @click="hide(work)"
          >
            <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 6h18" />
              <path d="M8 6V4h8v2" />
              <path d="M19 6l-1 14H6L5 6" />
            </svg>
            下架
          </button>
          <button
            v-if="work.status === 'hidden'"
            class="btn"
            type="button"
            :disabled="busyId === work.id"
            @click="restore(work)"
          >
            <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
            恢复上架
          </button>
          <button
            v-if="work.status !== 'removed'"
            class="btn btn--red"
            type="button"
            :disabled="busyId === work.id"
            @click="askRemove(work)"
          >
            <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 6h18" />
              <path d="M8 6V4h8v2" />
              <path d="M19 6l-1 14H6L5 6" />
              <path d="M10 11v6M14 11v6" />
            </svg>
            删除并清理文件
          </button>
        </div>
      </article>
    </section>
  </template>

  <ConfirmDialog
    v-if="confirmWork"
    :title="`删除《${confirmWork.title}》？`"
    message="会同时清理它的三件套与缩略图文件，且不能恢复上架。"
    confirm-label="删除并清理文件"
    danger
    @confirm="confirmRemove"
    @cancel="confirmWork = null"
  />
</template>
