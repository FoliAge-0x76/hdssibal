<script setup lang="ts">
import { ref } from 'vue'

import AdminAuditPanel from '@/components/AdminAuditPanel.vue'
import AdminCommentsPanel from '@/components/AdminCommentsPanel.vue'
import AdminExportPanel from '@/components/AdminExportPanel.vue'
import AdminReviewsPanel from '@/components/AdminReviewsPanel.vue'
import AdminRolesPanel from '@/components/AdminRolesPanel.vue'
import AdminStoragePanel from '@/components/AdminStoragePanel.vue'
import AdminWorksPanel from '@/components/AdminWorksPanel.vue'
import { useSessionStore } from '@/stores/session'

type TabKey = 'reviews' | 'works' | 'comments' | 'roles' | 'export' | 'audit' | 'storage'

const TABS: { key: TabKey; label: string }[] = [
  { key: 'reviews', label: '活动审核' },
  { key: 'works', label: '作品管理' },
  { key: 'comments', label: '评论管理' },
  { key: 'roles', label: '角色管理' },
  { key: 'export', label: '结果导出' },
  { key: 'audit', label: '审计日志' },
  { key: 'storage', label: '存储巡检' },
]

const session = useSessionStore()
const tab = ref<TabKey>('reviews')
</script>

<template>
  <section class="hero">
    <p class="hero__eyebrow">Console</p>
    <h1 class="hero__title">控制台</h1>
  </section>

  <p v-if="session.initializing" class="notice" role="status">正在确认登录状态…</p>

  <p v-else-if="!session.isAdmin" class="notice" role="status">只有站点管理员可以进入控制台。</p>

  <template v-else>
    <div class="tabs" role="tablist" aria-label="控制台功能">
      <button
        v-for="item in TABS"
        :key="item.key"
        class="tabs__tab"
        :class="{ 'tabs__tab--active': tab === item.key }"
        type="button"
        role="tab"
        :aria-selected="tab === item.key"
        @click="tab = item.key"
      >
        {{ item.label }}
      </button>
    </div>

    <AdminReviewsPanel v-if="tab === 'reviews'" />
    <AdminWorksPanel v-else-if="tab === 'works'" />
    <AdminCommentsPanel v-else-if="tab === 'comments'" />
    <AdminRolesPanel v-else-if="tab === 'roles'" />
    <AdminExportPanel v-else-if="tab === 'export'" />
    <AdminAuditPanel v-else-if="tab === 'audit'" />
    <AdminStoragePanel v-else />
  </template>
</template>
