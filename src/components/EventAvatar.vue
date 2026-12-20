<script setup lang="ts">
import { computed } from 'vue'

import {
  SEASON_LABELS,
  competitionLabel,
  formatLabel,
  seasonOf,
  type SeasonKey,
} from '@/lib/eventOptions'

const props = defineProps<{
  competitionType: string
  format: string
  /** 举办时间（投稿开始），用来判断季节 */
  date: string | null | undefined
}>()

const typeKind = computed(() =>
  props.competitionType === 'competitive' || props.competitionType === 'arena'
    ? 'competitive'
    : 'creation',
)

const formatKind = computed<'solo' | 'anonymous' | 'team'>(() => {
  if (props.format === 'team') return 'team'
  if (props.format === 'solo_no_name') return 'anonymous'
  return 'solo'
})

const season = computed<SeasonKey>(() => seasonOf(props.date))

const label = computed(
  () =>
    `${competitionLabel(props.competitionType)} · ${formatLabel(props.format)} · ${SEASON_LABELS[season.value]}`,
)
</script>

<template>
  <svg class="event-avatar" viewBox="0 0 64 64" role="img" :aria-label="label">
    <!-- 主菱形：赛事类型 -->
    <g class="event-avatar__diamond">
      <path class="event-avatar__frame" d="M32 4 50.5 22.5 32 41 13.5 22.5Z" />
      <g
        class="event-avatar__icon event-avatar__icon--lg"
        transform="translate(32 22.5) scale(0.85) translate(-12 -12)"
      >
        <template v-if="typeKind === 'competitive'">
          <!-- 竞技赛：奖杯 -->
          <path d="M8 21h8" />
          <path d="M12 17v4" />
          <path d="M7 4h10v5a5 5 0 0 1-10 0Z" />
          <path d="M7 6H4a3 3 0 0 0 3 3" />
          <path d="M17 6h3a3 3 0 0 1-3 3" />
        </template>
        <template v-else>
          <!-- 谱面创作赛：音符 -->
          <path d="M9.5 17.5V6.2L19 4.2v11.3" />
          <circle cx="6.9" cy="17.5" r="2.6" />
          <circle cx="16.4" cy="15.5" r="2.6" />
        </template>
      </g>
    </g>

    <!-- 左下菱形：赛制 -->
    <g class="event-avatar__diamond">
      <path class="event-avatar__frame" d="M17.5 35.5 30 48 17.5 60.5 5 48Z" />
      <g
        class="event-avatar__icon event-avatar__icon--sm"
        transform="translate(17.5 48) scale(0.68) translate(-12 -12)"
      >
        <template v-if="formatKind === 'team'">
          <!-- 团队战：两人 -->
          <circle cx="9" cy="8" r="3.4" />
          <path d="M2.6 19.6a6.4 6.4 0 0 1 12.8 0" />
          <circle cx="17.2" cy="9" r="2.7" />
          <path d="M15.4 14.4a5.4 5.4 0 0 1 6 4.8" />
        </template>
        <template v-else>
          <circle cx="12" cy="7.5" r="4" />
          <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
          <!-- 个人无名战：面罩挡住身份 -->
          <path v-if="formatKind === 'anonymous'" d="M8.3 7.5h7.4" />
        </template>
      </g>
    </g>

    <!-- 右下菱形：举办季节（随季节换色） -->
    <g class="event-avatar__diamond" :class="`event-avatar__diamond--${season}`">
      <path class="event-avatar__frame" d="M46.5 35.5 59 48 46.5 60.5 34 48Z" />
      <g
        class="event-avatar__icon event-avatar__icon--sm"
        transform="translate(46.5 48) scale(0.68) translate(-12 -12)"
      >
        <template v-if="season === 'spring'">
          <!-- 春：嫩芽 -->
          <path d="M12 21v-8.5" />
          <path d="M12 12.5C12 8.9 9.6 6.8 5.8 6.8c0 3.9 2.3 5.7 6.2 5.7Z" />
          <path d="M12 12.5c0-3.6 2.4-5.7 6.2-5.7 0 3.9-2.3 5.7-6.2 5.7Z" />
        </template>
        <template v-else-if="season === 'summer'">
          <!-- 夏：太阳 -->
          <circle cx="12" cy="12" r="4" />
          <path
            d="M12 3v2.6M12 18.4V21M3 12h2.6M18.4 12H21M5.7 5.7l1.8 1.8M16.5 16.5l1.8 1.8M18.3 5.7l-1.8 1.8M7.5 16.5l-1.8 1.8"
          />
        </template>
        <template v-else-if="season === 'autumn'">
          <!-- 秋：落叶 -->
          <path
            d="M20 4c-8 0-13.5 4.3-13.5 10.5 0 1.5.3 2.8 1 4 4-.5 7-2.1 9.3-4.7C18.8 11.6 20 8.4 20 4Z"
          />
          <path d="M4 20c1.7-2.7 3.9-4.9 6.5-6.6" />
        </template>
        <template v-else>
          <!-- 冬：雪花 -->
          <path d="M12 2.5v19M4.4 7.25l15.2 9.5M19.6 7.25 4.4 16.75" />
          <path d="M9.5 4.7 12 7.2l2.5-2.5M9.5 19.3 12 16.8l2.5 2.5" />
        </template>
      </g>
    </g>
  </svg>
</template>
