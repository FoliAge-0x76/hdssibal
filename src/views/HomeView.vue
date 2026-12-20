<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'

import ArchiveCard from '@/components/ArchiveCard.vue'
import EventCard from '@/components/EventCard.vue'
import { useNowClock } from '@/composables/useNowClock'
import { buildArchiveEntries, pickEndedEvents, type ArchiveEntry } from '@/lib/archive'
import { cloudbaseConfigError, isCloudBaseConfigured } from '@/lib/cloudbase'
import { deriveEventState } from '@/lib/eventStatus'
import { listEvents, type EventRecord } from '@/lib/rdb'
import { useSessionStore } from '@/stores/session'

const session = useSessionStore()
const { now } = useNowClock()

const events = ref<EventRecord[]>([])
const archive = ref<ArchiveEntry[]>([])
const loading = ref(true)
const error = ref<string | null>(cloudbaseConfigError?.message ?? null)

const recent = computed(() => {
  const active = events.value.filter((event) => deriveEventState(event, now.value).key !== 'ended')
  const pool = active.length
    ? active
    : events.value.filter((event) => deriveEventState(event, now.value).key === 'ended')

  return pool
    .slice()
    .sort((a, b) => new Date(b.rating_closes_at).getTime() - new Date(a.rating_closes_at).getTime())
    .slice(0, 3)
})

/** 正在收稿的那一届，「我要投稿」直接跳到它的投稿页；没有就回活动列表 */
const submitTarget = computed(() =>
  events.value.find((event) => deriveEventState(event, now.value).canSubmit),
)

onMounted(async () => {
  if (!isCloudBaseConfigured()) {
    loading.value = false
    return
  }

  try {
    events.value = await listEvents()
    const ended = pickEndedEvents(events.value, now.value)
    if (ended.length) archive.value = await buildArchiveEntries(ended, 3)
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '读取活动失败'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <section class="hero">
    <p class="hero__eyebrow">HD Ssibal Cup</p>
    <h1 class="hero__title">
      高清西八杯<br />
      <em>在线比赛会场</em>
    </h1>
    <p class="hero__lead">
      提交你的音游谱面作品，接受公众评分，实时查看排行榜。支持多届活动长期运营与往届归档。
    </p>
  </section>

  <section aria-labelledby="recent-title">
    <div class="section-head">
      <h2 id="recent-title" class="section-title">最近的活动</h2>
      <RouterLink class="section-head__link" to="/events">全部活动 →</RouterLink>
    </div>

    <p v-if="error" class="notice notice--error" role="status">{{ error }}</p>
    <p v-else-if="loading" class="notice" role="status">正在加载活动…</p>

    <div v-else-if="recent.length" class="event-grid">
      <EventCard v-for="event in recent" :key="event.id" :event="event" :now="now" />
    </div>

    <p v-else class="panel panel--muted panel__text">
      还没有活动。管理员创建第一届之后，这里会显示最近的活动。
    </p>
  </section>

  <section v-if="archive.length" aria-labelledby="archive-title">
    <div class="section-head">
      <h2 id="archive-title" class="section-title">往届赛果</h2>
      <RouterLink class="section-head__link" to="/archive">往届归档 →</RouterLink>
    </div>

    <ol class="archive-grid">
      <ArchiveCard v-for="item in archive" :key="item.event.id" :entry="item" />
    </ol>
  </section>

  <section class="panel panel--center" aria-labelledby="submit-title">
    <h2 id="submit-title" class="panel__title">我要投稿</h2>
    <p class="panel__text">
      投稿包由三个文件组成：track.mp3、maidata.txt、bg.png / bg.jpg，合计不超过 10 MB。
    </p>
    <RouterLink
      v-if="session.user && submitTarget"
      class="btn"
      :to="`/events/${submitTarget.slug}/submit`"
    >
      投稿到「{{ submitTarget.title }}」
    </RouterLink>
    <RouterLink v-else-if="session.user" class="btn btn--ghost" to="/events">
      当前没有开放投稿的活动
    </RouterLink>
    <button
      v-else
      class="btn"
      type="button"
      :disabled="!session.configured || session.initializing || session.pending"
      @click="session.signInWithGitHub()"
    >
      使用 GitHub 登录后投稿
    </button>
  </section>
</template>
