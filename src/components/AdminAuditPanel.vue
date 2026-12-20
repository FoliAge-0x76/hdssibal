<script setup lang="ts">
import { ref, watch } from 'vue'

import { listAuditLogs, type AuditLogRecord } from '@/lib/rdb'
import { useSessionStore } from '@/stores/session'

const ACTION_LABEL: Record<string, string> = {
  approve_event_request: '通过活动申请',
  reject_event_request: '驳回活动申请',
  set_work_status: '作品状态变更',
  moderate_comment: '评论管理',
  set_role: '角色变更',
}

const TARGET_LABEL: Record<string, string> = {
  event_request: '活动申请',
  work: '作品',
  comment: '评论',
  profile: '用户',
}

const session = useSessionStore()

const logs = ref<AuditLogRecord[]>([])
const loading = ref(true)
const loadError = ref<string | null>(null)
const actionError = ref<string | null>(null)

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  actionError.value = null
  try {
    logs.value = await listAuditLogs()
  } catch (caught) {
    loadError.value = caught instanceof Error ? caught.message : '读取审计日志失败'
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

function actionLabel(action: string): string {
  return ACTION_LABEL[action] ?? action
}

function targetLabel(type: string | null): string {
  if (!type) return '—'
  return TARGET_LABEL[type] ?? type
}

function detailsText(details: unknown): string {
  if (!details) return ''
  try {
    const text = typeof details === 'string' ? details : JSON.stringify(details)
    return text.length > 160 ? `${text.slice(0, 160)}…` : text
  } catch {
    return ''
  }
}

function formatTime(value: string): string {
  return new Date(value).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}
</script>

<template>
  <p v-if="loadError" class="notice notice--error" role="status">{{ loadError }}</p>
  <p v-else-if="loading" class="notice" role="status">正在加载审计日志…</p>

  <template v-else>
    <p v-if="actionError" class="notice notice--error" role="status">{{ actionError }}</p>

    <div class="action-row admin-export-actions">
      <button class="btn btn--ghost" type="button" @click="load">
        <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M21 12a9 9 0 1 1-2.6-6.4" />
          <path d="M21 3v6h-6" />
        </svg>
        刷新
      </button>
    </div>

    <p v-if="!logs.length" class="panel panel--muted panel__text">还没有审计记录。</p>

    <section v-else class="review-list" aria-label="审计日志">
      <article v-for="log in logs" :key="log.id" class="panel">
        <div class="review-head">
          <span class="event-state event-state--soon">{{ actionLabel(log.action) }}</span>
          <span class="review-head__time">{{ formatTime(log.created_at) }}</span>
        </div>

        <p class="panel__text">
          操作人：{{ log.profiles?.display_name ?? log.actor_id ?? '—' }}
          <template v-if="log.profiles?.github_login"
            >（@{{ log.profiles.github_login }}）</template
          >
          · 对象：{{ targetLabel(log.target_type) }}
          <code v-if="log.target_id" class="admin-code">{{ log.target_id }}</code>
        </p>

        <p v-if="log.reason" class="panel__text">原因：{{ log.reason }}</p>
        <p v-if="detailsText(log.details)" class="panel__text admin-audit-details">
          {{ detailsText(log.details) }}
        </p>
      </article>
    </section>
  </template>
</template>
