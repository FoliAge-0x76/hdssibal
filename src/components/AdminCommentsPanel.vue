<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'

import ConfirmDialog from '@/components/ConfirmDialog.vue'

import {
  adminModerateComment,
  listAdminComments,
  listAdminWorks,
  type AdminComment,
  type AdminWork,
} from '@/lib/rdb'
import { useSessionStore } from '@/stores/session'

const session = useSessionStore()

const comments = ref<AdminComment[]>([])
const works = ref<AdminWork[]>([])
const loading = ref(true)
const loadError = ref<string | null>(null)
const actionError = ref<string | null>(null)
const busyId = ref<string | null>(null)
const confirmComment = ref<AdminComment | null>(null)
const reasons = ref<Record<string, string>>({})
const showHidden = ref(true)

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    const [commentList, workList] = await Promise.all([listAdminComments(), listAdminWorks()])
    comments.value = commentList
    works.value = workList
  } catch (caught) {
    loadError.value = caught instanceof Error ? caught.message : '读取评论列表失败'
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

const workTitle = computed(() => {
  const map: Record<string, string> = {}
  for (const item of works.value) map[item.id] = item.title
  return map
})

const filtered = computed(() =>
  showHidden.value ? comments.value : comments.value.filter((item) => !item.hidden),
)

function formatTime(value: string): string {
  return new Date(value).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

async function moderate(
  comment: AdminComment,
  action: 'hide' | 'unhide' | 'delete',
): Promise<void> {
  const reason = (reasons.value[comment.id] ?? '').trim()
  if (action === 'hide' && !reason) {
    actionError.value = '隐藏评论必须填写原因'
    return
  }
  busyId.value = comment.id
  actionError.value = null
  try {
    await adminModerateComment(comment.id, action, reason)
    await load()
  } catch (caught) {
    actionError.value = caught instanceof Error ? caught.message : '处理评论失败'
  } finally {
    busyId.value = null
  }
}

function confirmDelete(): void {
  const comment = confirmComment.value
  confirmComment.value = null
  if (comment) void moderate(comment, 'delete')
}
</script>

<template>
  <p v-if="loadError" class="notice notice--error" role="status">{{ loadError }}</p>
  <p v-else-if="loading" class="notice" role="status">正在加载评论列表…</p>

  <template v-else>
    <p v-if="actionError" class="notice notice--error" role="status">{{ actionError }}</p>

    <label class="field--inline admin-inline-toggle">
      <input v-model="showHidden" type="checkbox" />
      <span>显示已隐藏的评论</span>
    </label>

    <p class="admin-summary">共 {{ filtered.length }} 条评论</p>

    <p v-if="!filtered.length" class="panel panel--muted panel__text">没有评论。</p>

    <section v-else class="review-list" aria-label="评论列表">
      <article v-for="comment in filtered" :key="comment.id" class="panel">
        <div class="review-head">
          <span v-if="comment.hidden" class="event-state event-state--soon">已隐藏</span>
          <span class="review-head__time">{{ formatTime(comment.created_at) }}</span>
          <span class="review-head__time">
            作品：<RouterLink :to="`/works/${comment.work_id}`">
              {{ workTitle[comment.work_id] ?? comment.work_id }}
            </RouterLink>
          </span>
        </div>

        <p class="panel__text">
          {{ comment.profiles?.display_name ?? '未知用户' }}
          <template v-if="comment.profiles?.github_login"
            >（@{{ comment.profiles.github_login }}）</template
          >
          · UID {{ comment.user_id }}
        </p>

        <p class="admin-comment-body">{{ comment.body }}</p>

        <label class="field">
          <span class="field__label">处理原因</span>
          <input
            v-model="reasons[comment.id]"
            class="field__input"
            type="text"
            placeholder="隐藏时必填，会写入审计日志"
          />
        </label>

        <div class="action-row">
          <button
            v-if="!comment.hidden"
            class="btn btn--ghost"
            type="button"
            :disabled="busyId === comment.id"
            @click="moderate(comment, 'hide')"
          >
            <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
              <path d="m4 4 16 16" />
            </svg>
            隐藏
          </button>
          <button
            v-else
            class="btn"
            type="button"
            :disabled="busyId === comment.id"
            @click="moderate(comment, 'unhide')"
          >
            <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
            取消隐藏
          </button>
          <button
            class="btn btn--red"
            type="button"
            :disabled="busyId === comment.id"
            @click="confirmComment = comment"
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
      </article>
    </section>
  </template>

  <ConfirmDialog
    v-if="confirmComment"
    title="删除这条评论？"
    :message="`来自 ${confirmComment.profiles?.display_name ?? '未知用户'} 的评论「${confirmComment.body.slice(0, 40)}${confirmComment.body.length > 40 ? '…' : ''}」删除后不可恢复。`"
    confirm-label="删除评论"
    danger
    @confirm="confirmDelete"
    @cancel="confirmComment = null"
  />
</template>
