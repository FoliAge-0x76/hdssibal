<script setup lang="ts">
import AdminReviewsPanel from '@/components/AdminReviewsPanel.vue'
import { useSessionStore } from '@/stores/session'

const session = useSessionStore()
</script>

<template>
  <section class="hero">
    <p class="hero__eyebrow">Console</p>
    <h1 class="hero__title">控制台</h1>
  </section>

  <p v-if="session.initializing" class="notice" role="status">正在确认登录状态…</p>
  <p v-else-if="!session.isAdmin" class="notice" role="status">只有站点管理员可以进入控制台。</p>
  <AdminReviewsPanel v-else />
</template>
