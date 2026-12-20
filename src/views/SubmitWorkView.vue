<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import { useNowClock } from '@/composables/useNowClock'
import { cloudbaseConfigError, isCloudBaseConfigured } from '@/lib/cloudbase'
import { deriveEventState } from '@/lib/eventStatus'
import { parseMaidata, pickDifficultyLevels, type MaidataMeta } from '@/lib/maidata'
import {
  getEventBySlug,
  isRegistered,
  listEvents,
  registerForEvent,
  type EventRecord,
} from '@/lib/rdb'
import { submitWork } from '@/lib/submission'
import {
  FILE_HINTS,
  FILE_ROLES,
  MAX_TOTAL_BYTES,
  TERMS_VERSION,
  formatBytes,
  makeThumbnail,
  sumBytes,
  totalError,
  validateWorkFile,
  type WorkFileRole,
} from '@/lib/workFiles'
import { useSessionStore } from '@/stores/session'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const { now } = useNowClock()

const slug = computed(() => String(route.params.slug ?? ''))

const event = ref<EventRecord | null>(null)
const submitEvents = ref<EventRecord[]>([])
const registered = ref(false)
const loading = ref(true)
const loadError = ref<string | null>(cloudbaseConfigError?.message ?? null)

const description = ref('')
const acceptedTerms = ref(false)

/** 作品标题不再手动填写：从 maidata.txt 的 &title 解析 */
const chartMeta = ref<MaidataMeta | null>(null)
const chartTitle = computed(() => (chartMeta.value?.title ?? '').trim())
/** works.title 有 2–60 字的库约束，超长曲名截断保存（完整曲名仍在 maidata.txt / 详情页展示） */
const titleForSubmit = computed(() => chartTitle.value.slice(0, 60))
/** 谱面难度落库，作品墙卡片要展示 */
const chartDifficulties = computed(() => pickDifficultyLevels(chartMeta.value))

const files = ref<Record<WorkFileRole, File | null>>({ track: null, chart: null, bg: null })
const fileErrors = ref<Record<WorkFileRole, string | null>>({ track: null, chart: null, bg: null })
const checking = ref<Record<WorkFileRole, boolean>>({ track: false, chart: false, bg: false })
const thumbBlob = ref<Blob | null>(null)

const submitting = ref(false)
const stage = ref('')
const submitError = ref<string | null>(null)
const signupBusy = ref(false)

const state = computed(() => (event.value ? deriveEventState(event.value, now.value) : null))
const canSubmitNow = computed(() => Boolean(state.value?.canSubmit))
/** 个人无名战：展示时隐藏作者署名，不再记录作者显示名 */
const anonymousEvent = computed(() => event.value?.format === 'solo_no_name')

const total = computed(() => sumBytes(files.value))
const overLimit = computed(() => totalError(files.value))
const remaining = computed(() => Math.max(0, MAX_TOTAL_BYTES - total.value))

const blockers = computed(() => {
  const list: string[] = []
  if (!event.value) return list
  if (!canSubmitNow.value) list.push('该活动当前不接受投稿')
  if (session.userId && !registered.value) list.push('请先在会场页报名')
  if (files.value.chart && chartTitle.value.length < 2) {
    list.push('maidata.txt 里没有可用的 &title')
  }
  if (!files.value.track) list.push('还缺：track.mp3')
  if (!files.value.chart) list.push('还缺：maidata.txt')
  if (!files.value.bg) list.push('还缺：bg.png 或 bg.jpg')
  if (overLimit.value) list.push(overLimit.value)
  if (description.value.length > 300) list.push('作品简介不能超过 300 字')
  if (!acceptedTerms.value) list.push('请勾选原创与授权声明')
  return list
})

const canSubmit = computed(() => blockers.value.length === 0 && !submitting.value)

async function load(currentSlug: string): Promise<void> {
  if (!currentSlug) return
  if (!isCloudBaseConfigured()) {
    loading.value = false
    return
  }

  loading.value = true
  loadError.value = null

  try {
    const [found, all] = await Promise.all([getEventBySlug(currentSlug), listEvents()])
    event.value = found
    submitEvents.value = all.filter((item) => deriveEventState(item, now.value).canSubmit)
    registered.value =
      found && session.userId ? await isRegistered(found.id, session.userId) : false
  } catch (caught) {
    loadError.value = caught instanceof Error ? caught.message : '读取活动失败'
  } finally {
    loading.value = false
  }
}

function onEventChange(picked: Event): void {
  const next = (picked.target as HTMLSelectElement).value
  if (next && next !== slug.value) void router.push(`/events/${next}/submit`)
}

async function signUp(): Promise<void> {
  if (!event.value || !session.userId) return
  signupBusy.value = true
  submitError.value = null
  try {
    await registerForEvent(event.value.id, session.userId)
    registered.value = true
  } catch (caught) {
    submitError.value = caught instanceof Error ? caught.message : '报名失败'
  } finally {
    signupBusy.value = false
  }
}

function resetThumb(): void {
  thumbBlob.value = null
}

async function onFileChange(role: WorkFileRole, picked: Event): Promise<void> {
  const input = picked.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  fileErrors.value[role] = null
  if (role === 'bg') resetThumb()
  if (role === 'chart') chartMeta.value = null
  if (!file) {
    files.value[role] = null
    return
  }

  checking.value[role] = true
  try {
    const message = await validateWorkFile(role, file)
    if (message) {
      fileErrors.value[role] = message
      files.value[role] = null
      input.value = ''
      return
    }

    files.value[role] = file

    if (role === 'chart') {
      chartMeta.value = parseMaidata(await file.text())
    }

    if (role === 'bg') {
      thumbBlob.value = await makeThumbnail(file)
    }
  } finally {
    checking.value[role] = false
  }
}

async function onSubmit(): Promise<void> {
  if (!canSubmit.value || !event.value || !session.userId) return
  const track = files.value.track
  const chart = files.value.chart
  const bg = files.value.bg
  if (!track || !chart || !bg) return

  submitting.value = true
  submitError.value = null

  try {
    const workId = await submitWork({
      eventId: event.value.id,
      userId: session.userId,
      title: titleForSubmit.value,
      // 非无名战用 GitHub 用户名；无名战不记作者署名
      authorDisplay: anonymousEvent.value ? '' : session.displayName,
      description: description.value.trim() || null,
      difficulties: chartDifficulties.value,
      termsVersion: TERMS_VERSION,
      track,
      chart,
      bg,
      thumb: thumbBlob.value,
      onStage: (next) => {
        stage.value = next
      },
    })
    await router.replace(`/works/${workId}`)
  } catch (caught) {
    submitError.value = caught instanceof Error ? caught.message : '提交失败，请稍后重试'
  } finally {
    submitting.value = false
    stage.value = ''
  }
}
onMounted(() => void load(slug.value))
watch([slug, () => session.userId], ([value]) => void load(value))
</script>

<template>
  <section class="hero">
    <p class="hero__eyebrow">Submit</p>
    <h1 class="hero__title">我要投稿</h1>
  </section>

  <p v-if="loadError" class="notice notice--error" role="status">{{ loadError }}</p>
  <p v-else-if="loading" class="notice" role="status">正在读取活动…</p>

  <section v-else-if="!event" class="panel panel--center">
    <h1 class="panel__title">找不到这届活动</h1>
    <p class="panel__text">链接可能已经失效或活动尚未通过审核。</p>
    <RouterLink class="btn" to="/events">返回活动列表</RouterLink>
  </section>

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

  <section v-else-if="!canSubmitNow" class="panel">
    <p class="panel__text">「{{ event.title }}」当前不接受投稿（{{ state?.hint }}）。</p>
    <RouterLink class="btn btn--ghost" :to="`/events/${event.slug}`">返回会场</RouterLink>
  </section>

  <template v-else>
    <p v-if="submitError" class="notice notice--error" role="status">{{ submitError }}</p>

    <section v-if="!registered" class="panel">
      <h2 class="panel__title">先完成报名</h2>
      <div class="action-row">
        <button
          v-if="state?.canSignup"
          class="btn"
          type="button"
          :disabled="signupBusy"
          @click="signUp"
        >
          {{ signupBusy ? '报名中…' : '立即报名' }}
        </button>
        <RouterLink v-else class="btn btn--ghost" :to="`/events/${event.slug}`">
          返回会场查看报名时间
        </RouterLink>
      </div>
    </section>

    <form v-else class="apply-form apply-form--work" @submit.prevent="onSubmit">
      <section class="panel">
        <label class="field">
          <span class="field__label">参赛活动</span>
          <select class="field__input" :value="slug" @change="onEventChange">
            <option v-for="item in submitEvents" :key="item.id" :value="item.slug">
              {{ item.title }}
            </option>
          </select>
        </label>

        <label class="field">
          <span class="field__label">作品简介（可选）</span>
          <textarea
            v-model="description"
            class="field__input field__input--area"
            rows="4"
            maxlength="300"
          ></textarea>
        </label>

        <div class="file-list">
          <div v-for="role in FILE_ROLES" :key="role" class="file-box">
            <div class="file-box__head">
              <span class="field__label">{{ FILE_HINTS[role].label }}</span>
              <code class="file-box__name">{{ FILE_HINTS[role].expected }}</code>
            </div>
            <input
              type="file"
              :accept="FILE_HINTS[role].accept"
              :aria-label="`${FILE_HINTS[role].label}（${FILE_HINTS[role].expected}）`"
              @change="onFileChange(role, $event)"
            />
            <p v-if="checking[role]" class="field__hint">正在校验…</p>
            <p v-else-if="fileErrors[role]" class="field__error">{{ fileErrors[role] }}</p>
            <p v-else-if="files[role]" class="field__hint">
              {{ formatBytes(files[role]!.size) }}
            </p>
          </div>
        </div>

        <p class="total-bar" :class="{ 'total-bar--over': Boolean(overLimit) }">
          已选合计 <strong>{{ formatBytes(total) }}</strong> / 10 MB，剩余
          {{ formatBytes(remaining) }}
        </p>

        <div class="field">
          <h2 class="field__label">原创与授权声明</h2>
          <p class="panel__text">
            上传即授权平台在站内存储、展示并提供下载；作品版权与合规责任由投稿者承担，侵权内容可投诉下架。
          </p>
          <label class="field--inline">
            <input v-model="acceptedTerms" type="checkbox" />
            <span>我确认投稿为本人原创或已获授权，并同意上述声明（{{ TERMS_VERSION }}）</span>
          </label>
        </div>

        <div class="action-row">
          <button class="btn" type="submit" :disabled="!canSubmit">
            {{ submitting ? stage || '提交中…' : '提交作品' }}
          </button>
          <RouterLink class="btn btn--ghost" :to="`/events/${event.slug}`">返回会场</RouterLink>
        </div>
      </section>
    </form>
  </template>
</template>
