<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'

import { useNowClock } from '@/composables/useNowClock'
import { cloudbaseConfigError, isCloudBaseConfigured } from '@/lib/cloudbase'
import {
  getEventById,
  getWorkById,
  listMyRatings,
  saveWorkRating,
  type EventRecord,
  type MyRating,
} from '@/lib/rdb'
import { formatStars, MAX_STARS, starFill, starTier } from '@/lib/stars'
import { useSessionStore } from '@/stores/session'

type MyRatingRow = MyRating & { workTitle: string; event: EventRecord | null }

const session = useSessionStore()
const { now } = useNowClock()

const rows = ref<MyRatingRow[]>([])
const loading = ref(true)
const error = ref<string | null>(cloudbaseConfigError?.message ?? null)
const busyId = ref('')
const actionError = ref<string | null>(null)

function canEdit(row: MyRatingRow): boolean {
  const event = row.event
  if (!event) return false
  return (
    now.value >= new Date(event.submit_opens_at).getTime() &&
    now.value < new Date(event.rating_closes_at).getTime()
  )
}

async function fetchRows(userId: string): Promise<MyRatingRow[]> {
  const ratings = await listMyRatings(userId)
  const works = await Promise.all(
    ratings.map((item) => getWorkById(item.work_id).catch(() => null)),
  )

  const eventIds = Array.from(new Set(ratings.map((item) => item.event_id)))
  const events = await Promise.all(eventIds.map((id) => getEventById(id).catch(() => null)))
  const eventById = new Map(
    events.filter((item): item is EventRecord => item !== null).map((item) => [item.id, item]),
  )

  return ratings.map((item, index) => ({
    ...item,
    workTitle: works[index]?.title ?? '作品',
    event: eventById.get(item.event_id) ?? null,
  }))
}

async function load(): Promise<void> {
  if (!isCloudBaseConfigured()) {
    loading.value = false
    return
  }
  if (!session.userId) {
    rows.value = []
    loading.value = false
    return
  }

  loading.value = true
  error.value = null
  try {
    rows.value = await fetchRows(session.userId)
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '读取我的评分失败'
  } finally {
    loading.value = false
  }
}

async function setScore(row: MyRatingRow, score: number): Promise<void> {
  if (!session.userId || busyId.value || !canEdit(row)) return

  busyId.value = row.id
  actionError.value = null
  try {
    await saveWorkRating({
      workId: row.work_id,
      eventId: row.event_id,
      userId: session.userId,
      score,
    })
    rows.value = await fetchRows(session.userId)
  } catch (caught) {
    actionError.value = caught instanceof Error ? caught.message : '修改评分失败'
  } finally {
    busyId.value = ''
  }
}

/** 点第 star 颗星（1–6）：右半边 = 整颗，左半边 = 半颗；键盘触发算整颗 */
function pickScore(picked: MouseEvent, star: number): number {
  if (picked.detail === 0) return star * 2
  const rect = (picked.currentTarget as HTMLElement).getBoundingClientRect()
  return picked.clientX - rect.left < rect.width / 2 ? star * 2 - 1 : star * 2
}

function formatDate(value: string): string {
  return new Date(value).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

onMounted(() => void load())
watch(
  () => session.userId,
  () => void load(),
)
</script>

<template>
  <section class="hero">
    <p class="hero__eyebrow">My Ratings</p>
    <h1 class="hero__title">我的评分</h1>
  </section>

  <p v-if="error" class="notice notice--error" role="status">{{ error }}</p>
  <p v-else-if="session.initializing" class="notice" role="status">正在确认登录状态…</p>

  <section v-else-if="!session.user" class="panel">
    <div class="action-row">
      <button
        class="btn"
        type="button"
        :disabled="session.pending"
        @click="session.signInWithGitHub()"
      >
        使用 GitHub 登录
      </button>
    </div>
  </section>

  <p v-else-if="loading" class="notice" role="status">正在加载我的评分…</p>

  <template v-else>
    <p v-if="actionError" class="notice notice--error" role="status">{{ actionError }}</p>

    <ul v-if="rows.length" class="my-ratings">
      <li v-for="row in rows" :key="row.id" class="panel my-ratings__item">
        <div class="my-ratings__main">
          <p class="my-ratings__event">{{ row.event?.title ?? '未知活动' }}</p>
          <RouterLink class="my-ratings__work" :to="`/works/${row.work_id}`">
            {{ row.workTitle }}
          </RouterLink>
          <p class="my-ratings__time">修改于 {{ formatDate(row.updated_at) }}</p>
        </div>

        <div
          class="rating"
          :class="`rating--${starTier(row.score)}`"
          role="group"
          :aria-label="`${row.workTitle} 我的评分`"
        >
          <button
            v-for="star in MAX_STARS"
            :key="star"
            class="rating__star"
            type="button"
            :disabled="busyId === row.id || !canEdit(row)"
            :aria-label="`${star} 星（${star * 2} 分）`"
            :aria-pressed="Number(row.score) === star * 2"
            @click="setScore(row, pickScore($event, star))"
          >
            <span class="star-fill" :style="{ width: `${starFill(row.score, star) * 100}%` }"
              >✦</span
            >✦
          </button>
          <span class="rating__mine">
            {{ row.score }} 分 · {{ formatStars(row.score) }} 星{{
              canEdit(row) ? '' : '（已锁定）'
            }}
          </span>
        </div>
      </li>
    </ul>

    <p v-else class="panel panel--muted panel__text">你还没有给任何作品评分。</p>
  </template>
</template>
