<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import { deriveEventState, formatRemaining } from '@/lib/eventStatus'
import { formatLabel } from '@/lib/eventOptions'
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
    <RouterLink
      class="event-card__cover"
      :to="`/events/${event.slug}`"
      tabindex="-1"
      aria-hidden="true"
    >
      <img v-if="event.cover_url" :src="event.cover_url" alt="" loading="lazy" />
      <span v-else class="event-card__cover-fallback">{{ event.title.slice(0, 1) }}</span>
    </RouterLink>

    <div class="event-card__body">
      <div class="event-card__head">
        <span class="event-state" :class="`event-state--${state.tone}`">{{ state.badge }}</span>
        <span v-if="event.is_invitational" class="badge">邀请赛</span>
        <span class="event-card__format">{{ formatLabel(event.format) }}</span>
      </div>

      <h3 class="event-card__title">
        <RouterLink :to="`/events/${event.slug}`">{{ event.title }}</RouterLink>
      </h3>

      <p v-if="event.subtitle" class="event-card__summary">{{ event.subtitle }}</p>

      <p v-if="remaining" class="event-card__countdown">
        <span class="event-card__countdown-label">{{ countdownLabel }}</span>
        <span class="event-card__countdown-value">{{ remaining }}</span>
      </p>
    </div>
  </article>
</template>
