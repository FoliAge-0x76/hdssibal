<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { useNowClock } from '@/composables/useNowClock'
import { cloudbaseConfigError, isCloudBaseConfigured } from '@/lib/cloudbase'
import { buildTimeline, deriveEventState, formatRemaining } from '@/lib/eventStatus'
import { renderMarkdown } from '@/lib/markdown'
import { getEventBySlug, listWorks, type EventRecord, type WorkCard } from '@/lib/rdb'

const route = useRoute()
const { now } = useNowClock()

const event = ref<EventRecord | null>(null)
const works = ref<WorkCard[]>([])
const loading = ref(true)
const notFound = ref(false)
const error = ref<string | null>(cloudbaseConfigError?.message ?? null)

const slug = computed(() => String(route.params.slug ?? ''))

const state = computed(() => (event.value ? deriveEventState(event.value, now.value) : null))
const remaining = computed(() =>
  state.value ? formatRemaining(state.value.endsAt, now.value) : '',
)
const timeline = computed(() => (event.value ? buildTimeline(event.value, now.value) : []))
const rulesHtml = computed(() =>
  event.value?.rules_md ? renderMarkdown(event.value.rules_md) : '',
)

const actions = computed(() => {
  if (!state.value) return []
  const list: string[] = []
  if (state.value.canSignup) list.push('现在可以报名')
  if (state.value.canSubmit) list.push('现在可以投稿')
  if (state.value.canRate) list.push('现在可以评分')
  return list
})

async function load(currentSlug: string): Promise<void> {
  if (!currentSlug) return

  loading.value = true
  notFound.value = false
  error.value = null

  if (!isCloudBaseConfigured()) {
    loading.value = false
    return
  }

  try {
    const found = await getEventBySlug(currentSlug)
    if (!found) {
      notFound.value = true
      event.value = null
      works.value = []
      return
    }

    event.value = found
    works.value = await listWorks(found.id)
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '读取活动失败'
  } finally {
    loading.value = false
  }
}

onMounted(() => void load(slug.value))
watch(slug, (value) => void load(value))

function formatDate(value: string): string {
  return new Date(value).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}
</script>

<template>
  <p v-if="error" class="notice notice--error" role="status">{{ error }}</p>
  <p v-else-if="loading" class="notice" role="status">正在加载活动…</p>

  <section v-else-if="notFound" class="panel panel--center">
    <h1 class="panel__title">找不到这届活动</h1>
    <p class="panel__text">链接可能已经失效，或者活动尚未创建。</p>
    <RouterLink class="btn" to="/events">返回活动列表</RouterLink>
  </section>

  <template v-else-if="event && state">
    <section class="event-hero">
      <p class="hero__eyebrow">Event</p>
      <h1 class="hero__title">{{ event.title }}</h1>
      <p v-if="event.summary" class="hero__lead">{{ event.summary }}</p>

      <div class="event-hero__status">
        <span class="event-state" :class="`event-state--${state.tone}`">{{ state.badge }}</span>
        <span class="event-hero__hint">{{ state.hint }}</span>
      </div>
    </section>

    <section class="panel panel--countdown" aria-labelledby="countdown-title">
      <h2 id="countdown-title" class="panel__title">当前阶段倒计时</h2>
      <p class="countdown" :class="`countdown--${state.tone}`">{{ remaining || '—' }}</p>
      <p class="panel__text">
        {{ state.hint }}
        <template v-if="actions.length">（{{ actions.join(' · ') }}）</template>
      </p>
    </section>

    <section class="panel" aria-labelledby="timeline-title">
      <h2 id="timeline-title" class="panel__title">时间轴</h2>
      <ol class="timeline">
        <li
          v-for="step in timeline"
          :key="step.label"
          class="timeline__item"
          :class="`timeline__item--${step.state}`"
        >
          <span class="timeline__dot" aria-hidden="true"></span>
          <div class="timeline__body">
            <p class="timeline__label">{{ step.label }}</p>
            <p class="timeline__time">{{ formatDate(step.at) }}</p>
          </div>
        </li>
      </ol>
    </section>

    <section class="panel" aria-labelledby="actions-title">
      <h2 id="actions-title" class="panel__title">我要参加</h2>
      <p class="panel__text">
        报名与投稿功能正在接入中。当前阶段：
        <strong>{{ state.hint }}</strong>
      </p>
      <div class="action-row">
        <button class="btn btn--ghost" type="button" disabled>报名（即将开放）</button>
        <button class="btn btn--ghost" type="button" disabled>我要投稿（即将开放）</button>
        <RouterLink class="btn btn--ghost" to="/about">先看投稿须知</RouterLink>
      </div>
    </section>

    <section aria-labelledby="wall-title">
      <h2 id="wall-title" class="section-title">作品墙</h2>

      <div v-if="works.length" class="work-grid">
        <article v-for="work in works" :key="work.id" class="work-card">
          <div class="work-card__cover" aria-hidden="true">
            <span>{{ work.title.slice(0, 1) }}</span>
          </div>
          <h3 class="work-card__title">{{ work.title }}</h3>
          <p class="work-card__author">{{ work.author_display }}</p>
        </article>
      </div>

      <p v-else class="panel panel--muted panel__text">
        本届还没有作品，第一个投稿吧。
      </p>
    </section>

    <section v-if="rulesHtml" class="panel" aria-labelledby="rules-title">
      <h2 id="rules-title" class="panel__title">活动规则</h2>
      <!-- eslint-disable-next-line vue/no-v-html -- markdown-it 已关闭 html，输出仅含自身生成的标签 -->
      <div class="prose" v-html="rulesHtml"></div>
    </section>
  </template>
</template>
