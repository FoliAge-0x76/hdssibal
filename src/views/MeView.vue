<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'

import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { useNowClock } from '@/composables/useNowClock'
import { cloudbaseConfigError, isCloudBaseConfigured } from '@/lib/cloudbase'
import { deriveEventState } from '@/lib/eventStatus'
import { difficultyLabel } from '@/lib/maidata'
import {
  getEventById,
  getEventLeaderboard,
  getProfileRecord,
  listMyWorks,
  type EventRecord,
  type MyWork,
  type ProfileRecord,
} from '@/lib/rdb'
import { preloadImage } from '@/lib/seo'
import { createWorkThumbUrls } from '@/lib/storage'
import { deleteWorkSubmission } from '@/lib/submission'
import { useSessionStore } from '@/stores/session'

type HonorRank = 1 | 2 | 3

type Honor = {
  key: string
  rank: HonorRank
  eventTitle: string
  workTitle: string
  score: number
  ratingCount: number
}

const RANK_LABEL: Record<HonorRank, string> = { 1: '冠军', 2: '亚军', 3: '季军' }
const ROLE_LABEL: Record<string, string> = { admin: '站点管理员' }
const STATUS_LABEL: Record<MyWork['status'], string> = {
  published: '',
  hidden: '已隐藏',
  removed: '已下架',
}

const session = useSessionStore()
const { now } = useNowClock()

const profile = ref<ProfileRecord | null>(null)
const works = ref<MyWork[]>([])
const events = ref<Record<string, EventRecord>>({})
const honors = ref<Honor[]>([])
const thumbUrls = ref<Record<string, string>>({})
const loading = ref(true)
const error = ref<string | null>(cloudbaseConfigError?.message ?? null)

const roleBadge = computed(() => (profile.value ? (ROLE_LABEL[profile.value.role] ?? '') : ''))

const avatarSrc = computed(() => profile.value?.avatar_url ?? session.avatarUrl)

const initial = computed(() =>
  (profile.value?.display_name ?? session.displayName ?? '?').slice(0, 1).toUpperCase(),
)

const bannerStyle = computed(() =>
  profile.value?.banner_url ? { backgroundImage: `url("${profile.value.banner_url}")` } : undefined,
)

/** 荣誉墙：已结束活动的排行榜里，我的作品拿到前 3 名就算一项荣誉 */
async function computeHonors(
  myWorks: MyWork[],
  eventById: Record<string, EventRecord>,
): Promise<Honor[]> {
  const myWorkIds = new Map<string, Set<string>>()
  for (const work of myWorks) {
    if (work.status !== 'published') continue
    const set = myWorkIds.get(work.event_id) ?? new Set<string>()
    set.add(work.id)
    myWorkIds.set(work.event_id, set)
  }

  const result: Honor[] = []
  for (const [eventId, workIds] of myWorkIds) {
    const event = eventById[eventId]
    if (!event || deriveEventState(event, now.value).key !== 'ended') continue

    const rows = await getEventLeaderboard(event.id).catch(() => [])
    for (const row of rows) {
      if (row.rank_no > 3 || !workIds.has(row.work_id)) continue
      const work = myWorks.find((item) => item.id === row.work_id)
      if (!work) continue
      result.push({
        key: `${event.id}-${work.id}`,
        rank: row.rank_no as HonorRank,
        eventTitle: event.title,
        workTitle: work.title,
        score: row.avg_score,
        ratingCount: row.rating_count,
      })
    }
  }

  return result.sort((a, b) => a.rank - b.rank || b.score - a.score)
}

async function load(): Promise<void> {
  if (!isCloudBaseConfigured()) {
    loading.value = false
    return
  }

  const userId = session.userId
  if (!userId) {
    profile.value = null
    works.value = []
    events.value = {}
    honors.value = []
    loading.value = false
    return
  }

  loading.value = true
  error.value = null
  try {
    const [record, myWorks] = await Promise.all([getProfileRecord(userId), listMyWorks(userId)])
    profile.value = record
    works.value = myWorks
    preloadImage(record?.banner_url)

    const eventIds = Array.from(new Set(myWorks.map((item) => item.event_id)))
    const eventList = await Promise.all(eventIds.map((id) => getEventById(id).catch(() => null)))
    const byId: Record<string, EventRecord> = {}
    for (const event of eventList) {
      if (event) byId[event.id] = event
    }
    events.value = byId

    thumbUrls.value = await createWorkThumbUrls(myWorks.map((item) => item.thumb_path ?? ''))
    honors.value = await computeHonors(myWorks, byId)
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '读取我的主页失败'
  } finally {
    loading.value = false
  }
}

onMounted(() => void load())
watch(
  () => session.userId,
  () => void load(),
)

/** 投稿期内（canSubmit）作者才能改 / 删自己的作品，截止后只读 */
function canModify(work: MyWork): boolean {
  const event = events.value[work.event_id]
  return Boolean(event && deriveEventState(event, now.value).canSubmit)
}

const confirmWork = ref<MyWork | null>(null)
const deletingId = ref<string | null>(null)
const actionError = ref<string | null>(null)

async function confirmDelete(): Promise<void> {
  const work = confirmWork.value
  confirmWork.value = null
  if (!work) return

  deletingId.value = work.id
  actionError.value = null
  try {
    await deleteWorkSubmission(work)
  } catch (caught) {
    actionError.value = caught instanceof Error ? caught.message : '删除作品失败'
  } finally {
    deletingId.value = null
  }
  // 行可能已被删掉但文件没清干净：无论成败都重新读一次，保证界面与库一致
  await load()
}
</script>

<template>
  <p v-if="error" class="notice notice--error" role="status">{{ error }}</p>
  <p v-else-if="session.initializing" class="notice" role="status">正在确认登录状态…</p>

  <section v-else-if="!session.user" class="panel panel--center">
    <h2 class="panel__title">登录后查看我的主页</h2>
    <p class="panel__text">个人资料、荣誉墙与我的作品都会显示在这里。</p>
    <button
      class="btn"
      type="button"
      :disabled="!session.configured || session.initializing || session.pending"
      @click="session.signInWithGitHub()"
    >
      使用 GitHub 登录
    </button>
  </section>

  <p v-else-if="loading" class="notice" role="status">正在加载我的主页…</p>

  <template v-else-if="profile">
    <section class="profile-header" aria-label="个人资料">
      <div
        class="profile-header__banner"
        :class="{ 'profile-header__banner--empty': !profile.banner_url }"
        :style="bannerStyle"
      >
        <span v-if="!profile.banner_url" class="profile-header__banner-hint">
          还没有设置主页背景图
        </span>
      </div>

      <div class="profile-header__body">
        <img
          v-if="avatarSrc"
          class="profile-header__avatar"
          :src="avatarSrc"
          alt=""
          width="84"
          height="84"
        />
        <span
          v-else
          class="profile-header__avatar profile-header__avatar--empty"
          aria-hidden="true"
        >
          {{ initial }}
        </span>

        <div class="profile-header__identity">
          <p class="profile-header__name">
            {{ profile.display_name }}
            <span v-if="roleBadge" class="profile-role">{{ roleBadge }}</span>
          </p>
          <p class="profile-header__uid">UID {{ profile.id }}</p>
        </div>

        <RouterLink class="btn btn--ghost profile-header__edit" to="/me/edit">
          <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
          编辑资料
        </RouterLink>

        <p v-if="profile.bio" class="profile-header__bio">{{ profile.bio }}</p>
        <p v-else class="profile-header__bio profile-header__bio--empty">还没有填写个人介绍。</p>
      </div>
    </section>

    <section aria-labelledby="honors-title">
      <h2 id="honors-title" class="section-title">荣誉墙</h2>

      <ol v-if="honors.length" class="honor-grid">
        <li v-for="item in honors" :key="item.key" class="honor" :class="`honor--${item.rank}`">
          <span class="honor__medal">{{ RANK_LABEL[item.rank] }}</span>
          <div class="honor__body">
            <p class="honor__event">{{ item.eventTitle }}</p>
            <p class="honor__detail">
              {{ item.workTitle }} · {{ item.score.toFixed(2) }} 分 · {{ item.ratingCount }} 人评分
            </p>
          </div>
        </li>
      </ol>

      <p v-else class="panel panel--muted panel__text">
        还没有荣誉：在已结束活动的排行榜拿到前三名后会展示在这里。
      </p>
    </section>

    <section aria-labelledby="my-works-title">
      <h2 id="my-works-title" class="section-title">我的作品（{{ works.length }}）</h2>

      <p v-if="actionError" class="notice notice--error" role="status">{{ actionError }}</p>

      <div v-if="works.length" class="work-grid">
        <div v-for="work in works" :key="work.id" class="work-card-shell">
          <article class="work-card">
            <RouterLink
              class="work-card__cover"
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

            <span v-if="work.status !== 'published'" class="work-card__flag">
              {{ STATUS_LABEL[work.status] }}
            </span>

            <div class="work-card__info">
              <p v-if="work.difficulties?.length" class="work-card__diffs">
                <span
                  v-for="item in work.difficulties"
                  :key="item.index"
                  class="diff-box diff-box--sm"
                  :class="`diff-box--${item.index}`"
                >
                  {{ difficultyLabel(item.index, item.level, work.difficulties.length) }}
                </span>
              </p>
              <h3 class="work-card__title">
                <RouterLink :to="`/works/${work.id}`">{{ work.title }}</RouterLink>
              </h3>
              <p class="work-card__author">{{ events[work.event_id]?.title ?? '未知活动' }}</p>
            </div>
          </article>

          <div v-if="canModify(work)" class="work-card-shell__actions">
            <RouterLink class="btn btn--ghost" :to="`/works/${work.id}/edit`">
              <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
              </svg>
              修改
            </RouterLink>
            <button
              class="btn btn--red"
              type="button"
              :disabled="deletingId === work.id"
              @click="confirmWork = work"
            >
              <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M3 6h18" />
                <path d="M8 6V4h8v2" />
                <path d="M19 6l-1 14H6L5 6" />
                <path d="M10 11v6M14 11v6" />
              </svg>
              删除
            </button>
          </div>
        </div>
      </div>

      <p v-else class="panel panel--muted panel__text">你还没有投稿过作品。</p>
    </section>
  </template>

  <ConfirmDialog
    v-if="confirmWork"
    :title="`删除《${confirmWork.title}》？`"
    message="会连同三件套与缩略图一起删除，已收到的评价也会一并消失，且不可恢复。"
    confirm-label="删除作品"
    danger
    @confirm="confirmDelete"
    @cancel="confirmWork = null"
  />
</template>
