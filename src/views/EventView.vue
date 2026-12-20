<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import ConfirmDialog from '@/components/ConfirmDialog.vue'
import EventAvatar from '@/components/EventAvatar.vue'
import { useNowClock } from '@/composables/useNowClock'
import { cloudbaseConfigError, isCloudBaseConfigured } from '@/lib/cloudbase'
import { competitionLabel, formatLabel } from '@/lib/eventOptions'
import { buildTimeline, deriveEventState, formatRemainingToMinute } from '@/lib/eventStatus'
import { difficultyLabel } from '@/lib/maidata'
import { renderMarkdown } from '@/lib/markdown'
import {
  getEventBySlug,
  listMyRequests,
  listRegistrants,
  listWorkWall,
  registerForEvent,
  submitEventRequest,
  type EventRecord,
  type EventRequest,
  type Registrant,
  type WorkWallItem,
  type WorkWallSort,
} from '@/lib/rdb'
import { preloadImage, setPageMeta } from '@/lib/seo'
import { createWorkThumbUrls } from '@/lib/storage'
import { useSessionStore } from '@/stores/session'

const route = useRoute()
const session = useSessionStore()
const { now } = useNowClock()

const event = ref<EventRecord | null>(null)
const works = ref<WorkWallItem[]>([])
const wallSort = ref<WorkWallSort>('new')
const wallTotal = ref(0)
const wallBusy = ref(false)
const wallError = ref<string | null>(null)
const thumbUrls = ref<Record<string, string>>({})
const registrants = ref<Registrant[]>([])
const myRequests = ref<EventRequest[]>([])
const loading = ref(true)
const notFound = ref(false)
const error = ref<string | null>(cloudbaseConfigError?.message ?? null)
const busy = ref(false)

const slug = computed(() => String(route.params.slug ?? ''))
const hasMoreWorks = computed(() => works.value.length < wallTotal.value)

const state = computed(() => (event.value ? deriveEventState(event.value, now.value) : null))
const remaining = computed(() =>
  state.value ? formatRemainingToMinute(state.value.endsAt, now.value) : '',
)
const timeline = computed(() => (event.value ? buildTimeline(event.value, now.value) : []))
/** 报名按钮禁用时的说明：区分「还没开始」和「已经结束」 */
const signupBlockedTitle = computed(() => {
  if (!state.value || state.value.canSignup) return undefined
  return state.value.key === 'upcoming' ? '报名尚未开始' : '报名期已结束'
})
const rulesHtml = computed(() =>
  event.value?.rules_md ? renderMarkdown(event.value.rules_md) : '',
)

const bannerStyle = computed(() =>
  event.value?.cover_url ? { backgroundImage: `url("${event.value.cover_url}")` } : undefined,
)

const isOwner = computed(() => Boolean(session.userId) && event.value?.owner_id === session.userId)
const canManage = computed(() => isOwner.value || session.isAdmin)

const isRegistered = computed(
  () =>
    Boolean(session.userId) && registrants.value.some((item) => item.user_id === session.userId),
)
const signupBusy = ref(false)
const actionError = ref<string | null>(null)

async function signUp(): Promise<void> {
  if (!event.value || !session.userId) return
  signupBusy.value = true
  actionError.value = null
  try {
    await registerForEvent(event.value.id, session.userId)
    registrants.value = await listRegistrants(event.value.id)
  } catch (caught) {
    actionError.value = caught instanceof Error ? caught.message : '报名失败'
  } finally {
    signupBusy.value = false
  }
}

const pendingRequest = computed(() =>
  myRequests.value.find(
    (item) => item.status === 'pending' && item.target_event_id === event.value?.id,
  ),
)

/** 拉一页作品墙并合并缩略图地址（首屏、切换排序、加载更多共用） */
async function fetchWall(eventId: string, offset = 0): Promise<WorkWallItem[]> {
  const page = await listWorkWall(eventId, { sort: wallSort.value, offset })
  wallTotal.value = page.total || wallTotal.value
  const urls = await createWorkThumbUrls(page.items.map((item) => item.thumb_path ?? ''))
  thumbUrls.value = { ...thumbUrls.value, ...urls }
  return page.items
}

async function loadMoreWorks(): Promise<void> {
  if (!event.value || wallBusy.value) return
  wallBusy.value = true
  wallError.value = null
  try {
    const more = await fetchWall(event.value.id, works.value.length)
    works.value = [...works.value, ...more]
  } catch (caught) {
    wallError.value = caught instanceof Error ? caught.message : '加载更多作品失败'
  } finally {
    wallBusy.value = false
  }
}

async function changeSort(next: WorkWallSort): Promise<void> {
  if (!event.value || next === wallSort.value || wallBusy.value) return
  wallSort.value = next
  wallBusy.value = true
  wallError.value = null
  try {
    works.value = await fetchWall(event.value.id)
  } catch (caught) {
    wallError.value = caught instanceof Error ? caught.message : '读取作品墙失败'
  } finally {
    wallBusy.value = false
  }
}

async function load(currentSlug: string): Promise<void> {
  if (!currentSlug) return

  loading.value = true
  notFound.value = false
  error.value = null
  wallSort.value = 'new'
  wallTotal.value = 0
  wallError.value = null
  thumbUrls.value = {}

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
      registrants.value = []
      return
    }

    event.value = found
    setPageMeta({
      title: found.title,
      description: found.subtitle || found.summary || null,
      image: found.cover_url,
      path: `/events/${found.slug}`,
    })
    preloadImage(found.cover_url)

    const [wallItems, registrantList] = await Promise.all([
      fetchWall(found.id),
      listRegistrants(found.id),
    ])
    works.value = wallItems
    registrants.value = registrantList

    if (session.userId) {
      myRequests.value = await listMyRequests(session.userId)
    }
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '读取活动失败'
  } finally {
    loading.value = false
  }
}

const confirmDeleteOpen = ref(false)

function askDelete(): void {
  if (!event.value || !session.userId) return
  confirmDeleteOpen.value = true
}

async function confirmDelete(): Promise<void> {
  if (!event.value || !session.userId) return
  confirmDeleteOpen.value = false

  busy.value = true
  error.value = null
  try {
    await submitEventRequest({
      kind: 'delete',
      requesterId: session.userId,
      targetEventId: event.value.id,
      payload: {
        title: event.value.title,
        signup_opens_at: event.value.signup_opens_at,
        submit_opens_at: event.value.submit_opens_at,
        signup_closes_at: event.value.signup_closes_at,
        submit_closes_at: event.value.submit_closes_at,
        rating_closes_at: event.value.rating_closes_at,
      },
    })
    myRequests.value = await listMyRequests(session.userId)
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '提交删除申请失败'
  } finally {
    busy.value = false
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
    <p class="panel__text">链接可能已经失效、活动尚未通过审核，或已经被删除。</p>
    <RouterLink class="btn" to="/events">返回活动列表</RouterLink>
  </section>

  <template v-else-if="event && state">
    <section class="event-hero">
      <div
        class="event-hero__banner"
        :class="{ 'event-hero__banner--empty': !event.cover_url }"
        :style="bannerStyle"
      >
        <span v-if="!event.cover_url" class="event-hero__banner-hint"> 还没有设置活动封面 </span>
      </div>

      <div class="event-hero__body">
        <div class="event-hero__head">
          <EventAvatar
            :competition-type="event.competition_type"
            :format="event.format"
            :date="event.submit_opens_at || event.signup_opens_at"
          />
          <div class="event-hero__heading">
            <h1 class="hero__title">{{ event.title }}</h1>
            <p v-if="event.subtitle" class="hero__lead">{{ event.subtitle }}</p>
          </div>
        </div>

        <div class="event-hero__status">
          <span class="event-state" :class="`event-state--${state.tone}`">{{ state.badge }}</span>
          <span class="badge">{{ competitionLabel(event.competition_type) }}</span>
          <span class="badge">{{ formatLabel(event.format) }}</span>
          <span v-if="event.is_invitational" class="badge">邀请赛</span>
          <span v-if="event.review_status !== 'published'" class="badge">
            审核状态：{{ event.review_status }}
          </span>
        </div>

        <div v-if="canManage" class="action-row">
          <RouterLink class="btn btn--white" :to="`/events/${event.slug}/edit`">
            <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
            </svg>
            修改活动
          </RouterLink>
          <button class="btn btn--red" type="button" :disabled="busy" @click="askDelete">
            <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M3 6h18" />
              <path d="M8 6V4h8v2" />
              <path d="M19 6l-1 14H6L5 6" />
              <path d="M10 11v6M14 11v6" />
            </svg>
            申请删除
          </button>
        </div>

        <p v-if="pendingRequest" class="notice" role="status">
          你有一条待审核的{{ pendingRequest.kind === 'delete' ? '删除' : '修改' }}申请，站点管理员
          通过后才会生效。
        </p>
      </div>
    </section>

    <section v-if="rulesHtml" class="panel" aria-labelledby="rules-title">
      <h2 id="rules-title" class="panel__title">活动详情</h2>
      <!-- eslint-disable-next-line vue/no-v-html -- markdown-it 已关闭 html，输出仅含自身生成的标签 -->
      <div class="prose" v-html="rulesHtml"></div>
    </section>

    <div class="event-overview">
      <section class="panel event-stage" aria-label="当前阶段">
        <p class="event-stage__count">
          <template v-if="remaining">
            <span class="event-stage__prefix">{{ state.badge }} · 剩余</span>
            <span class="countdown" :class="`countdown--${state.tone}`">{{ remaining }}</span>
          </template>
          <template v-else>
            <span class="event-stage__prefix">当前阶段</span>
            <span class="countdown countdown--done">{{ state.badge }}</span>
          </template>
        </p>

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

      <div class="event-side">
        <aside class="panel event-registrants" aria-labelledby="registrants-preview-title">
          <div class="event-registrants__inner">
            <RouterLink
              id="registrants-preview-title"
              class="event-registrants__title"
              :to="`/events/${event.slug}/registrants`"
            >
              已报名选手（{{ registrants.length }}）<span aria-hidden="true"> ›</span>
            </RouterLink>

            <div class="event-registrants__body">
              <ul v-if="registrants.length" class="registrant-preview">
                <li v-for="item in registrants" :key="item.user_id" class="registrant">
                  <img
                    v-if="item.profiles?.avatar_url"
                    class="registrant__avatar"
                    :src="item.profiles.avatar_url"
                    alt=""
                    loading="lazy"
                  />
                  <span
                    v-else
                    class="registrant__avatar registrant__avatar--empty"
                    aria-hidden="true"
                  ></span>
                  <span class="registrant__name">
                    {{ item.profiles?.display_name ?? item.profiles?.github_login ?? '匿名选手' }}
                  </span>
                </li>
              </ul>
              <p v-else class="panel__text">还没有人报名。</p>
            </div>
          </div>
        </aside>

        <p v-if="actionError" class="notice notice--error" role="status">{{ actionError }}</p>

        <button
          v-if="!session.user"
          class="btn event-side__cta"
          type="button"
          :disabled="session.pending || session.initializing || !state.canSignup"
          :title="signupBlockedTitle"
          @click="session.signInWithGitHub()"
        >
          <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M19 8v6M22 11h-6" />
          </svg>
          报名
        </button>
        <RouterLink
          v-else-if="isRegistered && state.canSubmit"
          class="btn event-side__cta"
          :to="`/events/${event.slug}/submit`"
        >
          <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <path d="M17 8l-5-5-5 5" />
            <path d="M12 3v12" />
          </svg>
          投稿
        </RouterLink>
        <button
          v-else-if="isRegistered"
          class="btn event-side__cta"
          type="button"
          disabled
          title="当前不接受投稿"
        >
          <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <path d="M17 8l-5-5-5 5" />
            <path d="M12 3v12" />
          </svg>
          投稿
        </button>
        <button
          v-else
          class="btn event-side__cta"
          type="button"
          :disabled="signupBusy || !state.canSignup"
          :title="signupBlockedTitle"
          @click="signUp"
        >
          <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M19 8v6M22 11h-6" />
          </svg>
          {{ signupBusy ? '报名中…' : '报名' }}
        </button>
      </div>
    </div>

    <div class="event-links">
      <RouterLink class="btn btn--gold" :to="`/events/${event.slug}/leaderboard`">
        <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8 21h8" />
          <path d="M12 17v4" />
          <path d="M7 4h10v5a5 5 0 0 1-10 0Z" />
          <path d="M7 6H4a3 3 0 0 0 3 3" />
          <path d="M17 6h3a3 3 0 0 1-3 3" />
        </svg>
        排行榜
      </RouterLink>
      <RouterLink class="btn btn--verdigris" to="/about">
        <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
          <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z" />
        </svg>
        投稿须知
      </RouterLink>
    </div>

    <section v-if="event.is_invitational" class="panel" aria-labelledby="invite-title">
      <h2 id="invite-title" class="panel__title">受邀选手 UID</h2>
      <p v-if="event.invite_accounts.length" class="invite-list">
        <span v-for="account in event.invite_accounts" :key="account" class="badge">
          {{ account }}
        </span>
      </p>
      <p v-else class="panel__text">尚未填写受邀选手 UID。</p>
    </section>

    <section aria-labelledby="wall-title">
      <div class="section-head">
        <h2 id="wall-title" class="section-title">作品墙（{{ wallTotal }}）</h2>

        <div v-if="works.length" class="work-wall__sort" role="group" aria-label="作品墙排序">
          <button
            class="tabs__tab"
            :class="{ 'tabs__tab--active': wallSort === 'new' }"
            type="button"
            :aria-pressed="wallSort === 'new'"
            :disabled="wallBusy"
            @click="changeSort('new')"
          >
            最新投稿
          </button>
          <button
            class="tabs__tab"
            :class="{ 'tabs__tab--active': wallSort === 'score' }"
            type="button"
            :aria-pressed="wallSort === 'score'"
            :disabled="wallBusy"
            @click="changeSort('score')"
          >
            评分最高
          </button>
        </div>
      </div>

      <p v-if="wallError" class="notice notice--error" role="status">{{ wallError }}</p>

      <template v-if="works.length">
        <div class="work-grid">
          <article v-for="work in works" :key="work.id" class="work-card">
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

            <span v-if="work.rating_count > 0" class="work-card__score">
              ✦ {{ work.avg_score?.toFixed(2) }} · {{ work.rating_count }} 人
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
              <p
                v-if="event.format !== 'solo_no_name' && work.author_display"
                class="work-card__author"
              >
                {{ work.author_display }}
              </p>
            </div>
          </article>
        </div>

        <div v-if="hasMoreWorks" class="work-wall__more">
          <button class="btn btn--ghost" type="button" :disabled="wallBusy" @click="loadMoreWorks">
            {{ wallBusy ? '加载中…' : `加载更多（还剩 ${wallTotal - works.length} 件）` }}
          </button>
        </div>
      </template>

      <p v-else class="panel panel--muted panel__text">本届还没有作品，第一个投稿吧。</p>
    </section>
  </template>

  <ConfirmDialog
    v-if="confirmDeleteOpen && event"
    title="申请删除活动"
    :message="`确定申请删除「${event.title}」？提交后需要站点管理员审核通过。`"
    confirm-label="申请删除"
    danger
    @confirm="confirmDelete"
    @cancel="confirmDeleteOpen = false"
  />
</template>
