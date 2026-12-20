<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { adminSetRole, listAdminProfiles, type AdminProfile } from '@/lib/rdb'
import { useSessionStore } from '@/stores/session'

const session = useSessionStore()

const profiles = ref<AdminProfile[]>([])
const loading = ref(true)
const loadError = ref<string | null>(null)
const actionError = ref<string | null>(null)
const busyId = ref<string | null>(null)
const reasons = ref<Record<string, string>>({})
const keyword = ref('')

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    profiles.value = await listAdminProfiles()
  } catch (caught) {
    loadError.value = caught instanceof Error ? caught.message : '读取用户列表失败'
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

const filtered = computed(() => {
  const kw = keyword.value.trim().toLowerCase()
  if (!kw) return profiles.value
  return profiles.value.filter((item) =>
    [item.display_name, item.github_login ?? '', item.id].join(' ').toLowerCase().includes(kw),
  )
})

function formatTime(value: string): string {
  return new Date(value).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
}

type RoleChange = { profile: AdminProfile; nextRole: 'admin' | 'user' }

const pendingRole = ref<RoleChange | null>(null)

function askToggleRole(profile: AdminProfile): void {
  pendingRole.value = { profile, nextRole: profile.role === 'admin' ? 'user' : 'admin' }
}

function confirmToggleRole(): void {
  const pending = pendingRole.value
  pendingRole.value = null
  if (pending) void applyRole(pending.profile, pending.nextRole)
}

async function applyRole(profile: AdminProfile, nextRole: 'admin' | 'user'): Promise<void> {
  const reason = (reasons.value[profile.id] ?? '').trim()

  busyId.value = profile.id
  actionError.value = null
  try {
    await adminSetRole(profile.id, nextRole, reason)
    await load()
  } catch (caught) {
    actionError.value = caught instanceof Error ? caught.message : '修改角色失败'
  } finally {
    busyId.value = null
  }
}
</script>

<template>
  <p v-if="loadError" class="notice notice--error" role="status">{{ loadError }}</p>
  <p v-else-if="loading" class="notice" role="status">正在加载用户列表…</p>

  <template v-else>
    <p v-if="actionError" class="notice notice--error" role="status">{{ actionError }}</p>

    <label class="field admin-toolbar__field">
      <span class="field__label">搜索用户</span>
      <input
        v-model="keyword"
        class="field__input"
        type="search"
        placeholder="昵称 / GitHub 用户名 / UID"
      />
    </label>

    <p class="admin-summary">共 {{ filtered.length }} 位用户</p>

    <section class="review-list" aria-label="用户列表">
      <article v-for="profile in filtered" :key="profile.id" class="panel">
        <div class="review-head">
          <span
            class="event-state"
            :class="profile.role === 'admin' ? 'event-state--live' : 'event-state--soon'"
          >
            {{ profile.role === 'admin' ? '站点管理员' : '普通用户' }}
          </span>
          <span class="review-head__time">加入于 {{ formatTime(profile.created_at) }}</span>
          <span v-if="profile.id === session.userId" class="review-head__time"
            >（当前登录账号）</span
          >
        </div>

        <div class="admin-user">
          <img
            v-if="profile.avatar_url"
            class="admin-user__avatar"
            :src="profile.avatar_url"
            alt=""
          />
          <span v-else class="admin-user__avatar admin-user__avatar--empty" aria-hidden="true">
            {{ profile.display_name.slice(0, 1).toUpperCase() }}
          </span>
          <div>
            <p class="panel__title admin-user__name">{{ profile.display_name }}</p>
            <p class="panel__text">
              <template v-if="profile.github_login">@{{ profile.github_login }} · </template>
              UID {{ profile.id }}
            </p>
          </div>
        </div>

        <label class="field">
          <span class="field__label">变更原因</span>
          <input
            v-model="reasons[profile.id]"
            class="field__input"
            type="text"
            placeholder="可选，会写入审计日志"
          />
        </label>

        <div class="action-row">
          <button
            v-if="profile.role !== 'admin'"
            class="btn"
            type="button"
            :disabled="busyId === profile.id"
            @click="askToggleRole(profile)"
          >
            <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M19 8v6M22 11h-6" />
            </svg>
            设为管理员
          </button>
          <button
            v-else
            class="btn btn--ghost"
            type="button"
            :disabled="busyId === profile.id || profile.id === session.userId"
            :title="profile.id === session.userId ? '不能撤销自己的管理员权限' : undefined"
            @click="askToggleRole(profile)"
          >
            <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M17 11h5" />
            </svg>
            撤销管理员
          </button>
        </div>
      </article>
    </section>
  </template>

  <ConfirmDialog
    v-if="pendingRole"
    :title="
      pendingRole.nextRole === 'admin'
        ? `把「${pendingRole.profile.display_name}」设为站点管理员？`
        : `撤销「${pendingRole.profile.display_name}」的管理员权限？`
    "
    :message="
      pendingRole.nextRole === 'admin'
        ? '管理员在控制台里可以审核活动申请、下架或删除作品与评论、调整其他用户的角色。'
        : '撤销后该用户立即失去控制台的全部操作权限。'
    "
    :confirm-label="pendingRole.nextRole === 'admin' ? '设为管理员' : '撤销管理员'"
    :danger="pendingRole.nextRole === 'user'"
    @confirm="confirmToggleRole"
    @cancel="pendingRole = null"
  />
</template>
