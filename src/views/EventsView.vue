<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'

import EventCard from '@/components/EventCard.vue'
import { useNowClock } from '@/composables/useNowClock'
import { cloudbaseConfigError, isCloudBaseConfigured } from '@/lib/cloudbase'
import { deriveEventState } from '@/lib/eventStatus'
import { listEvents, type EventRecord } from '@/lib/rdb'
import { useSessionStore } from '@/stores/session'

const session = useSessionStore()
const { now } = useNowClock()

const events = ref<EventRecord[]>([])
const loading = ref(true)
const error = ref<string | null>(cloudbaseConfigError?.message ?? null)

const active = computed(() =>
  events.value
    .filter((event) => deriveEventState(event, now.value).key !== 'ended')
    .sort(
      (a, b) => new Date(a.submit_closes_at).getTime() - new Date(b.submit_closes_at).getTime(),
    ),
)

const ended = computed(() =>
  events.value
    .filter((event) => deriveEventState(event, now.value).key === 'ended')
    .sort(
      (a, b) => new Date(b.rating_closes_at).getTime() - new Date(a.rating_closes_at).getTime(),
    ),
)

onMounted(async () => {
  if (!isCloudBaseConfigured()) {
    loading.value = false
    return
  }

  try {
    events.value = await listEvents()
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '读取活动列表失败'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <section class="hero">
    <p class="hero__eyebrow">Events</p>
    <h1 class="hero__title">活动列表</h1>
    <p class="hero__lead">进行中的比赛在最上方，已结束的活动归档在下方，可随时翻查。</p>

    <div class="action-row">
      <RouterLink v-if="session.user" class="btn" to="/events/new">申请创建活动</RouterLink>
      <button
        v-else
        class="btn"
        type="button"
        :disabled="session.pending"
        @click="session.signInWithGitHub()"
      >
        登录后申请创建活动
      </button>
      <RouterLink v-if="session.isAdmin" class="btn btn--ghost" to="/admin/reviews">
        活动审核
      </RouterLink>
    </div>

    <p class="hero__note">申请提交后由站点管理员审核，通过后才会出现在列表。</p>
  </section>

  <p v-if="error" class="notice notice--error" role="status">{{ error }}</p>

  <p v-else-if="loading" class="notice" role="status">正在加载活动…</p>

  <template v-else>
    <section aria-labelledby="active-title">
      <h2 id="active-title" class="section-title">进行中</h2>

      <div v-if="active.length" class="event-grid">
        <EventCard v-for="event in active" :key="event.id" :event="event" :now="now" />
      </div>

      <p v-else class="panel panel--muted panel__text">
        当前没有进行中的活动。新一届开放后会出现在这里。
      </p>
    </section>

    <section aria-labelledby="ended-title">
      <h2 id="ended-title" class="section-title">已结束</h2>

      <div v-if="ended.length" class="event-grid">
        <EventCard v-for="event in ended" :key="event.id" :event="event" :now="now" />
      </div>

      <p v-else class="panel panel--muted panel__text">还没有结束的活动。</p>
    </section>
  </template>
</template>
