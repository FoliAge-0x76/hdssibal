<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { useNowClock } from '@/composables/useNowClock'
import { cloudbaseConfigError, isCloudBaseConfigured } from '@/lib/cloudbase'
import { deriveEventState } from '@/lib/eventStatus'
import {
  getEventBySlug,
  getEventLeaderboard,
  listWorks,
  type EventRecord,
  type LeaderboardRow,
  type WorkCard,
} from '@/lib/rdb'
import { createWorkThumbUrls } from '@/lib/storage'
import { MAX_POINTS, MAX_STARS, starFill, starTier } from '@/lib/stars'

type RankedWork = LeaderboardRow & { work: WorkCard }

const route = useRoute()
const { now } = useNowClock()

const event = ref<EventRecord | null>(null)
const works = ref<WorkCard[]>([])
const rows = ref<LeaderboardRow[]>([])
const thumbUrls = ref<Record<string, string>>({})
const loading = ref(true)
const notFound = ref(false)
const error = ref<string | null>(cloudbaseConfigError?.message ?? null)

const slug = computed(() => String(route.params.slug ?? ''))
const state = computed(() => (event.value ? deriveEventState(event.value, now.value) : null))

const workById = computed(() => new Map(works.value.map((item) => [item.id, item])))

const ranked = computed<RankedWork[]>(() =>
  rows.value
    .map((row) => {
      const work = workById.value.get(row.work_id)
      return work ? { ...row, work } : null
    })
    .filter((item): item is RankedWork => item !== null),
)

const unrated = computed(() => {
  const rated = new Set(rows.value.map((row) => row.work_id))
  return works.value.filter((item) => !rated.has(item.id))
})

function showAuthor(work: WorkCard): boolean {
  return event.value?.format !== 'solo_no_name' && Boolean(work.author_display)
}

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
      rows.value = []
      return
    }

    event.value = found
    const [workList, board] = await Promise.all([
      listWorks(found.id),
      getEventLeaderboard(found.id),
    ])
    works.value = workList
    rows.value = board
    thumbUrls.value = await createWorkThumbUrls(workList.map((item) => item.thumb_path ?? ''))
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '读取排行榜失败'
  } finally {
    loading.value = false
  }
}

onMounted(() => void load(slug.value))
watch(slug, (value) => void load(value))
</script>

<template>
  <p v-if="error" class="notice notice--error" role="status">{{ error }}</p>
  <p v-else-if="loading" class="notice" role="status">正在加载排行榜…</p>

  <section v-else-if="notFound" class="panel panel--center">
    <h1 class="panel__title">找不到这届活动</h1>
    <RouterLink class="btn" to="/events">返回活动列表</RouterLink>
  </section>

  <template v-else-if="event">
    <section class="hero">
      <p class="hero__eyebrow">Leaderboard</p>
      <h1 class="hero__title">{{ event.title }} · 排行榜</h1>
      <p v-if="state" class="hero__lead">{{ state.hint }}</p>
      <div class="action-row">
        <RouterLink class="btn btn--ghost" :to="`/events/${event.slug}`">返回会场</RouterLink>
      </div>
    </section>

    <section aria-labelledby="board-title">
      <h2 id="board-title" class="section-title">排行</h2>

      <ol v-if="ranked.length" class="leaderboard">
        <li
          v-for="item in ranked"
          :key="item.work_id"
          class="leaderboard__row"
          :class="item.rank_no <= 3 ? `leaderboard__row--rank-${item.rank_no}` : ''"
        >
          <span class="leaderboard__rank">{{ item.rank_no }}</span>
          <RouterLink
            class="leaderboard__cover"
            :to="`/works/${item.work_id}`"
            :aria-label="`${item.work.title} 详情`"
          >
            <img
              v-if="item.work.thumb_path && thumbUrls[item.work.thumb_path]"
              :src="thumbUrls[item.work.thumb_path]"
              :alt="`${item.work.title} 封面`"
              loading="lazy"
            />
            <span v-else>{{ item.work.title.slice(0, 1) }}</span>
          </RouterLink>
          <div class="leaderboard__main">
            <RouterLink class="leaderboard__title" :to="`/works/${item.work_id}`">
              {{ item.work.title }}
            </RouterLink>
            <p v-if="showAuthor(item.work)" class="leaderboard__author">
              {{ item.work.author_display }}
            </p>
          </div>
          <div class="leaderboard__score">
            <div class="leaderboard__score-line">
              <span
                class="star-row"
                :class="`star-row--${starTier(item.avg_score)}`"
                aria-hidden="true"
              >
                <span v-for="star in MAX_STARS" :key="star" class="star"
                  ><span
                    class="star-fill"
                    :style="{ width: `${starFill(item.avg_score, star) * 100}%` }"
                    >✦</span
                  >✦</span
                >
              </span>
              <strong
                class="leaderboard__avg"
                :class="`leaderboard__avg--${starTier(item.avg_score)}`"
                >{{ item.avg_score.toFixed(2) }}</strong
              >
              <span class="leaderboard__unit">/ {{ MAX_POINTS }}</span>
            </div>
            <span class="leaderboard__count">{{ item.rating_count }} 人评分</span>
          </div>
        </li>
      </ol>

      <p v-else class="panel panel--muted panel__text">还没有作品获得评分。</p>
    </section>

    <section v-if="unrated.length" aria-labelledby="unrated-title">
      <h2 id="unrated-title" class="section-title">暂无评分（{{ unrated.length }}）</h2>

      <ol class="leaderboard leaderboard--unrated">
        <li v-for="work in unrated" :key="work.id" class="leaderboard__row">
          <span class="leaderboard__rank">—</span>
          <RouterLink
            class="leaderboard__cover"
            :to="`/works/${work.id}`"
            :aria-label="`${work.title} 详情`"
          >
            <img
              v-if="work.thumb_path && thumbUrls[work.thumb_path]"
              :src="thumbUrls[work.thumb_path]"
              :alt="`${work.title} 封面`"
              loading="lazy"
            />
            <span v-else>{{ work.title.slice(0, 1) }}</span>
          </RouterLink>
          <div class="leaderboard__main">
            <RouterLink class="leaderboard__title" :to="`/works/${work.id}`">
              {{ work.title }}
            </RouterLink>
            <p v-if="showAuthor(work)" class="leaderboard__author">{{ work.author_display }}</p>
          </div>
          <div class="leaderboard__score">
            <span class="leaderboard__count">暂无评分</span>
          </div>
        </li>
      </ol>
    </section>
  </template>
</template>
