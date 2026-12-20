<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { useNowClock } from '@/composables/useNowClock'
import { cloudbaseConfigError, isCloudBaseConfigured } from '@/lib/cloudbase'
import { buildTimeline, deriveEventState, formatRemainingToMinute } from '@/lib/eventStatus'
import { competitionLabel, formatLabel } from '@/lib/eventOptions'
import { difficultyLabel } from '@/lib/maidata'
import { renderMarkdown } from '@/lib/markdown'
import {
  getEventBySlug,
  listMyRequests,
  listRegistrants,
  listWorks,
  registerForEvent,
  submitEventRequest,
  type EventRecord,
  type EventRequest,
  type Registrant,
  type WorkCard,
} from '@/lib/rdb'
import { createWorkThumbUrls } from '@/lib/storage'
import { useSessionStore } from '@/stores/session'

const route = useRoute()
const session = useSessionStore()
const { now } = useNowClock()

const event = ref<EventRecord | null>(null)
const works = ref<WorkCard[]>([])
const thumbUrls = ref<Record<string, string>>({})
const registrants = ref<Registrant[]>([])
const myRequests = ref<EventRequest[]>([])
const loading = ref(true)
const notFound = ref(false)
const error = ref<string | null>(cloudbaseConfigError?.message ?? null)
const busy = ref(false)

const slug = computed(() => String(route.params.slug ?? ''))

const state = computed(() => (event.value ? deriveEventState(event.value, now.value) : null))
const remaining = computed(() =>
  state.value ? formatRemainingToMinute(state.value.endsAt, now.value) : '',
)
const timeline = computed(() => (event.value ? buildTimeline(event.value, now.value) : []))
const rulesHtml = computed(() =>
  event.value?.rules_md ? renderMarkdown(event.value.rules_md) : '',
)

const isOwner = computed(
  () => Boolean(session.userId) && event.value?.owner_id === session.userId,
)
const canManage = computed(() => isOwner.value || session.isAdmin)

const isRegistered = computed(
  () => Boolean(session.userId) && registrants.value.some((item) => item.user_id === session.userId),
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
      registrants.value = []
      return
    }

    event.value = found
    const [workList, registrantList] = await Promise.all([
      listWorks(found.id),
      listRegistrants(found.id),
    ])
    works.value = workList
    registrants.value = registrantList
    thumbUrls.value = await createWorkThumbUrls(
      workList.map((item) => item.thumb_path ?? ''),
    )

    if (session.userId) {
      myRequests.value = await listMyRequests(session.userId)
    }
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '读取活动失败'
  } finally {
    loading.value = false
  }
}

async function requestDelete(): Promise<void> {
  if (!event.value || !session.userId) return
  if (!window.confirm(`确定申请删除「${event.value.title}」？提交后需要站点管理员审核通过。`)) return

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
      <img
        v-if="event.cover_url"
        class="event-hero__cover"
        :src="event.cover_url"
        :alt="`${event.title} 封面`"
      />
      <p class="hero__eyebrow">Event</p>
      <h1 class="hero__title">{{ event.title }}</h1>
      <p v-if="event.subtitle" class="hero__lead">{{ event.subtitle }}</p>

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
        <RouterLink class="btn btn--ghost" :to="`/events/${event.slug}/edit`">申请修改</RouterLink>
        <button class="btn btn--ghost" type="button" :disabled="busy" @click="requestDelete">
          申请删除
        </button>
      </div>

      <p v-if="pendingRequest" class="notice" role="status">
        你有一条待审核的{{ pendingRequest.kind === 'delete' ? '删除' : '修改' }}申请，站点管理员
        通过后才会生效。
      </p>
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

      <aside class="panel event-registrants" aria-labelledby="registrants-preview-title">
        <div class="event-registrants__inner">
          <RouterLink
            id="registrants-preview-title"
            class="event-registrants__title"
            :to="`/events/${event.slug}/registrants`"
          >
            已报名（{{ registrants.length }}）<span aria-hidden="true"> ›</span>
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
    </div>

    <section v-if="event.is_invitational" class="panel" aria-labelledby="invite-title">
      <h2 id="invite-title" class="panel__title">受邀账号</h2>
      <p v-if="event.invite_accounts.length" class="invite-list">
        <span v-for="account in event.invite_accounts" :key="account" class="badge">
          {{ account }}
        </span>
      </p>
      <p v-else class="panel__text">尚未填写受邀账号。</p>
    </section>

    <section class="panel" aria-labelledby="actions-title">
      <h2 id="actions-title" class="panel__title">我要参加</h2>
      <p class="panel__text">
        当前阶段：<strong>{{ state.hint }}</strong>
      </p>
      <p v-if="actionError" class="notice notice--error" role="status">{{ actionError }}</p>

      <div class="action-row">
        <template v-if="!session.user">
          <button
            class="btn"
            type="button"
            :disabled="session.pending || session.initializing"
            @click="session.signInWithGitHub()"
          >
            登录后报名 / 投稿
          </button>
        </template>

        <template v-else>
          <button
            v-if="!isRegistered && state.canSignup"
            class="btn"
            type="button"
            :disabled="signupBusy"
            @click="signUp"
          >
            {{ signupBusy ? '报名中…' : '报名参加' }}
          </button>
          <span v-else-if="isRegistered" class="badge">已报名</span>
          <span v-else class="badge">报名期已结束</span>

          <RouterLink
            v-if="state.canSubmit && isRegistered"
            class="btn"
            :to="`/events/${event.slug}/submit`"
          >
            我要投稿
          </RouterLink>
          <button v-else class="btn btn--ghost" type="button" disabled>
            {{ state.canSubmit ? '报名后才能投稿' : '当前不接受投稿' }}
          </button>
        </template>

        <RouterLink class="btn btn--ghost" :to="`/events/${event.slug}/leaderboard`">
          查看排行榜
        </RouterLink>
        <RouterLink class="btn btn--ghost" to="/about">先看投稿须知</RouterLink>
      </div>
    </section>

    <section aria-labelledby="wall-title">
      <h2 id="wall-title" class="section-title">作品墙</h2>

      <div v-if="works.length" class="work-grid">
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
            <p v-if="event.format !== 'solo_no_name' && work.author_display" class="work-card__author">
              {{ work.author_display }}
            </p>
          </div>
        </article>
      </div>

      <p v-else class="panel panel--muted panel__text">本届还没有作品，第一个投稿吧。</p>
    </section>

    <section v-if="rulesHtml" class="panel" aria-labelledby="rules-title">
      <h2 id="rules-title" class="panel__title">活动详情</h2>
      <!-- eslint-disable-next-line vue/no-v-html -- markdown-it 已关闭 html，输出仅含自身生成的标签 -->
      <div class="prose" v-html="rulesHtml"></div>
    </section>
  </template>
</template>
