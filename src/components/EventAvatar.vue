<script setup lang="ts">
import { computed, useId } from 'vue'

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

const uid = useId()
const seasonFrameGradient = `url(#${uid}-season-frame)`
const seasonIconGradient = `url(#${uid}-season-icon)`
</script>

<template>
  <svg
    class="event-avatar"
    :class="`event-avatar--${season}`"
    viewBox="0 0 64 64"
    role="img"
    :aria-label="label"
  >
    <defs>
      <!-- 季节渐变：外框用 64 网格坐标，图标用自身 24 网格坐标 -->
      <linearGradient
        :id="`${uid}-season-frame`"
        gradientUnits="userSpaceOnUse"
        x1="11"
        y1="4.3"
        x2="53"
        y2="46.3"
      >
        <stop offset="0" class="event-avatar__stop-start" />
        <stop offset="1" class="event-avatar__stop-end" />
      </linearGradient>
      <linearGradient
        :id="`${uid}-season-icon`"
        gradientUnits="userSpaceOnUse"
        x1="2"
        y1="2"
        x2="22"
        y2="22"
      >
        <stop offset="0" class="event-avatar__stop-start" />
        <stop offset="1" class="event-avatar__stop-end" />
      </linearGradient>
    </defs>

    <!-- 主菱形（中央）：举办季节，渐变外框 + 渐充实心图标 -->
    <g class="event-avatar__diamond event-avatar__diamond--season">
      <path
        class="event-avatar__frame"
        :style="{ stroke: seasonFrameGradient }"
        d="M32 4.3 53 25.3 32 46.3 11 25.3Z"
      />
      <g
        class="event-avatar__icon event-avatar__icon--lg"
        :style="{ fill: seasonIconGradient }"
        transform="translate(32 25.3) scale(0.9) translate(-12 -12)"
      >
        <template v-if="season === 'spring'">
          <!-- 春：樱花 -->
          <path
            d="M12 11.7C10.6 10 9.8 8 10.4 6.1 10.8 4.8 11.5 4 12 3.6c.5.4 1.2 1.2 1.6 2.5.6 1.9-.2 3.9-1.6 5.6Z"
          />
          <path
            d="M12 11.7C10.6 10 9.8 8 10.4 6.1 10.8 4.8 11.5 4 12 3.6c.5.4 1.2 1.2 1.6 2.5.6 1.9-.2 3.9-1.6 5.6Z"
            transform="rotate(72 12 12)"
          />
          <path
            d="M12 11.7C10.6 10 9.8 8 10.4 6.1 10.8 4.8 11.5 4 12 3.6c.5.4 1.2 1.2 1.6 2.5.6 1.9-.2 3.9-1.6 5.6Z"
            transform="rotate(144 12 12)"
          />
          <path
            d="M12 11.7C10.6 10 9.8 8 10.4 6.1 10.8 4.8 11.5 4 12 3.6c.5.4 1.2 1.2 1.6 2.5.6 1.9-.2 3.9-1.6 5.6Z"
            transform="rotate(216 12 12)"
          />
          <path
            d="M12 11.7C10.6 10 9.8 8 10.4 6.1 10.8 4.8 11.5 4 12 3.6c.5.4 1.2 1.2 1.6 2.5.6 1.9-.2 3.9-1.6 5.6Z"
            transform="rotate(288 12 12)"
          />
        </template>
        <template v-else-if="season === 'summer'">
          <!-- 夏：叶子 -->
          <path
            d="M20 4c-8 0-13.5 4.3-13.5 10.5 0 1.5.3 2.8 1 4 4-.5 7-2.1 9.3-4.7C18.8 11.6 20 8.4 20 4Z"
          />
          <path
            d="M4 20c1.7-2.7 3.9-4.9 6.5-6.6"
            fill="none"
            stroke="currentColor"
            stroke-width="1.9"
            stroke-linecap="round"
          />
        </template>
        <template v-else-if="season === 'autumn'">
          <!-- 秋：枫叶 -->
          <path
            d="M21.79 13 16 16l1 2-4-.75V21h-2v-3.75L7 18l1-2-5.79-3 1-1.73L1.61 8l3.6-.23 1-1.77 3.42 3.9L8 5h2l2-3 2 3h2l-1.63 4.9L17.79 6l1 1.73 3.6.23-1.6 3.23Z"
          />
        </template>
        <template v-else>
          <!-- 冬：雪花 -->
          <path
            d="m20.79 13.95-2.33.62-2-1.13v-2.88l2-1.13 2.33.62.52-1.93-1.77-.47.46-1.77-1.93-.52-.62 2.33-2 1.13L13 7.38V5.12l1.71-1.71L13.29 2 12 3.29 10.71 2 9.29 3.41 11 5.12v2.26L8.5 8.82l-2-1.13-.58-2.33L4 5.88l.47 1.77-1.77.47.52 1.93 2.33-.62 2 1.13v2.89l-2 1.13-2.33-.62-.52 1.93 1.77.47L4 18.12l1.93.52.62-2.33 2-1.13L11 16.62v2.26l-1.71 1.71L10.71 22 12 20.71 13.29 22l1.41-1.41-1.7-1.71v-2.26l2.5-1.45 2 1.13.62 2.33 1.88-.51-.47-1.77 1.77-.47zM9.5 10.56 12 9.11l2.5 1.45v2.88L12 14.89l-2.5-1.45z"
          />
        </template>
      </g>
    </g>

    <!-- 左下菱形：赛事类型（左顶点与中央菱形左顶点对齐） -->
    <g class="event-avatar__diamond">
      <path class="event-avatar__frame" d="M20.4 41.2 29.8 50.6 20.4 60 11 50.6Z" />
      <g
        class="event-avatar__icon event-avatar__icon--sm"
        transform="translate(20.4 50.6) scale(0.55) translate(-12 -12)"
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

    <!-- 右下菱形：赛制（右顶点与中央菱形右顶点对齐） -->
    <g class="event-avatar__diamond">
      <path class="event-avatar__frame" d="M43.6 41.2 53 50.6 43.6 60 34.2 50.6Z" />
      <g
        class="event-avatar__icon event-avatar__icon--sm"
        transform="translate(43.6 50.6) scale(0.55) translate(-12 -12)"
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
  </svg>
</template>
