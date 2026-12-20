<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'

import { formatLabel } from '@/lib/eventOptions'
import { useSessionStore } from '@/stores/session'
import {
  approveEventRequest,
  listPendingRequests,
  rejectEventRequest,
  type EventRequest,
} from '@/lib/rdb'

const session = useSessionStore()

const requests = ref<EventRequest[]>([])
const loading = ref(true)
const loadError = ref<string | null>(null)
const actionError = ref<string | null>(null)
const busyId = ref<string | null>(null)
const notes = ref<Record<string, string>>({})

const kindLabel: Record<EventRequest['kind'], string> = {
  create: '新建活动',
  update: '修改活动',
  delete: '删除活动',
}

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null

  try {
    requests.value = await listPendingRequests()
  } catch (caught) {
    loadError.value = caught instanceof Error ? caught.message : '读取待审核申请失败'
  } finally {
    loading.value = false
  }
}

async function approve(request: EventRequest): Promise<void> {
  busyId.value = request.id
  actionError.value = null
  try {
    await approveEventRequest(request.id, notes.value[request.id] ?? '')
    await load()
  } catch (caught) {
    actionError.value = caught instanceof Error ? caught.message : '通过审核失败'
  } finally {
    busyId.value = null
  }
}

async function reject(request: EventRequest): Promise<void> {
  busyId.value = request.id
  actionError.value = null
  try {
    await rejectEventRequest(request.id, notes.value[request.id] ?? '')
    await load()
  } catch (caught) {
    actionError.value = caught instanceof Error ? caught.message : '驳回失败'
  } finally {
    busyId.value = null
  }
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

const pendingCount = computed(() => requests.value.length)
let loaded = false

/**
 * 角色是异步读出来的：直接进这个页面时 onMounted 早于 profiles 加载完成，
 * 因此要跟着 isAdmin 的变化再触发加载。
 */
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
</script>

<template>
  <p v-if="loadError" class="notice notice--error" role="status">{{ loadError }}</p>
  <p v-else-if="loading" class="notice" role="status">正在加载待审核申请…</p>

  <template v-else>
    <p v-if="actionError" class="notice notice--error" role="status">{{ actionError }}</p>

    <p v-if="pendingCount === 0" class="panel panel--muted panel__text">没有待审核的活动申请。</p>

    <section v-else class="review-list" aria-labelledby="pending-title">
      <h2 id="pending-title" class="section-title">待审核的活动申请（{{ pendingCount }}）</h2>
      <article v-for="request in requests" :key="request.id" class="panel">
        <div class="review-head">
          <span class="event-state event-state--soon">{{ kindLabel[request.kind] }}</span>
          <span class="review-head__time">{{ formatTime(request.created_at) }}</span>
        </div>

        <h2 class="panel__title">{{ request.payload.title || '（无标题）' }}</h2>
        <p v-if="request.payload.subtitle" class="panel__text">{{ request.payload.subtitle }}</p>

        <dl class="review-meta">
          <div>
            <dt>赛制</dt>
            <dd>{{ formatLabel(request.payload.format ?? 'solo_normal') }}</dd>
          </div>
          <div>
            <dt>邀请赛</dt>
            <dd>{{ request.payload.is_invitational ? '是' : '否' }}</dd>
          </div>
          <div>
            <dt>投稿截止</dt>
            <dd>
              {{
                request.payload.submit_closes_at
                  ? formatTime(request.payload.submit_closes_at)
                  : '—'
              }}
            </dd>
          </div>
          <div>
            <dt>评分截止</dt>
            <dd>
              {{
                request.payload.rating_closes_at
                  ? formatTime(request.payload.rating_closes_at)
                  : '—'
              }}
            </dd>
          </div>
        </dl>

        <p v-if="request.payload.is_invitational" class="panel__text">
          受邀选手 UID：{{ (request.payload.invite_accounts ?? []).join('、') || '（未填写）' }}
        </p>

        <img
          v-if="request.payload.cover_url"
          class="review-cover"
          :src="request.payload.cover_url"
          alt="申请用活动封面"
        />

        <label class="field">
          <span class="field__label">审核备注</span>
          <input
            v-model="notes[request.id]"
            class="field__input"
            type="text"
            placeholder="通过可留空；驳回请写明原因"
          />
        </label>

        <div class="action-row">
          <button
            class="btn"
            type="button"
            :disabled="busyId === request.id"
            @click="approve(request)"
          >
            <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 6 9 17l-5-5" />
            </svg>
            通过
          </button>
          <button
            class="btn btn--ghost"
            type="button"
            :disabled="busyId === request.id"
            @click="reject(request)"
          >
            <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
            驳回
          </button>
          <RouterLink
            v-if="request.target_event_id"
            class="btn btn--ghost"
            :to="`/events/${request.target_event_id}`"
          >
            <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
              <path d="M15 3h6v6" />
              <path d="M10 14 21 3" />
            </svg>
            查看目标活动
          </RouterLink>
        </div>
      </article>
    </section>
  </template>
</template>
