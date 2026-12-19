<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'

import EventCard from '@/components/EventCard.vue'
import { useNowClock } from '@/composables/useNowClock'
import { cloudbaseConfigError, isCloudBaseConfigured } from '@/lib/cloudbase'
import { deriveEventState } from '@/lib/eventStatus'
import { listEvents, type EventRecord } from '@/lib/rdb'

const { now } = useNowClock()

const events = ref<EventRecord[]>([])
const loading = ref(true)
const error = ref<string | null>(cloudbaseConfigError?.message ?? null)

const recent = computed(() => {
  const active = events.value.filter(
    (event) => deriveEventState(event, now.value).key !== 'ended',
  )
  const pool = active.length
    ? active
    : events.value.filter((event) => deriveEventState(event, now.value).key === 'ended')

  return pool
    .slice()
    .sort(
      (a, b) => new Date(b.rating_closes_at).getTime() - new Date(a.rating_closes_at).getTime(),
    )
    .slice(0, 3)
})

const roadmap = [
  { state: '已就绪', text: '站点骨架、路由、深浅色主题与静态托管回退规则' },
  { state: '已就绪', text: 'GitHub 登录、活动列表与会场页、活动申请审核' },
  { state: '已就绪', text: '报名与投稿三件套上传（track.mp3 / maidata.txt / bg.*）' },
  { state: '进行中', text: '评分、排行榜、管理后台与往届归档' },
]

onMounted(async () => {
  if (!isCloudBaseConfigured()) {
    loading.value = false
    return
  }

  try {
    events.value = await listEvents()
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

  <section class="panel" aria-labelledby="status-title">
    <h2 id="status-title" class="panel__title">会场正在搭建中</h2>
    <p class="panel__text">
      活动浏览、报名与投稿三件套已开放；评分与排行榜将陆续上线。
    </p>
    <ul class="state-list">
      <li v-for="item in roadmap" :key="item.text">
        <span class="badge">{{ item.state }}</span>
        <span>{{ item.text }}</span>
      </li>
    </ul>
  </section>
</template>
