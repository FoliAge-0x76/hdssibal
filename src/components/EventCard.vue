<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import { deriveEventState, formatRemaining } from '@/lib/eventStatus'
import type { EventRecord } from '@/lib/rdb'

const props = defineProps<{
  event: EventRecord
  now: number
}>()

const state = computed(() => deriveEventState(props.event, props.now))

const remaining = computed(() => formatRemaining(state.value.endsAt, props.now))

const countdownLabel = computed(
  () =>
    ({
      upcoming: '距离报名开始',
      signup: '距离报名结束',
      submit: '距离投稿截止',
      rating: '距离评分截止',
      ended: '',
    })[state.value.key],
)
</script>

<template>
  <article class="event-card">
    <div class="event-card__head">
      <span class="event-state" :class="`event-state--${state.tone}`">{{ state.badge }}</span>
      <span v-if="remaining" class="event-card__countdown">
        {{ countdownLabel }} {{ remaining }}
      </span>
    </div>

    <h3 class="event-card__title">
      <RouterLink :to="`/events/${event.slug}`">{{ event.title }}</RouterLink>
    </h3>

    <p v-if="event.summary" class="event-card__summary">{{ event.summary }}</p>

    <dl class="event-card__meta">
      <div>
        <dt>投稿截止</dt>
        <dd>{{ new Date(event.submit_closes_at).toLocaleDateString('zh-CN') }}</dd>
      </div>
      <div>
        <dt>评分截止</dt>
        <dd>{{ new Date(event.rating_closes_at).toLocaleDateString('zh-CN') }}</dd>
      </div>
    </dl>

    <RouterLink class="event-card__cta" :to="`/events/${event.slug}`">进入会场</RouterLink>
  </article>
</template>
