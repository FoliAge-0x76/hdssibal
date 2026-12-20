<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'

import ConfirmDialog from '@/components/ConfirmDialog.vue'
import { useNowClock } from '@/composables/useNowClock'
import { cloudbaseConfigError, isCloudBaseConfigured } from '@/lib/cloudbase'
import { deriveEventState } from '@/lib/eventStatus'
import { parseMaidata, pickDifficultyLevels, type MaidataMeta } from '@/lib/maidata'
import { getEventById, getWorkById, type EventRecord, type WorkRecord } from '@/lib/rdb'
import { deleteWorkSubmission, updateWorkSubmission } from '@/lib/submission'
import {
  FILE_HINTS,
  FILE_ROLES,
  MAX_TOTAL_BYTES,
  formatBytes,
  makeThumbnail,
  validateWorkFile,
  type WorkFileRole,
} from '@/lib/workFiles'
import { useSessionStore } from '@/stores/session'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()
const { now } = useNowClock()

const id = computed(() => String(route.params.id ?? ''))

const work = ref<WorkRecord | null>(null)
const event = ref<EventRecord | null>(null)
const loading = ref(true)
const loadError = ref<string | null>(cloudbaseConfigError?.message ?? null)

const description = ref('')
/** 只装了「要替换的文件」；null 表示保留原文件 */
const files = ref<Record<WorkFileRole, File | null>>({ track: null, chart: null, bg: null })
const fileErrors = ref<Record<WorkFileRole, string | null>>({ track: null, chart: null, bg: null })
const checking = ref<Record<WorkFileRole, boolean>>({ track: false, chart: false, bg: false })
const chartMeta = ref<MaidataMeta | null>(null)
const thumbBlob = ref<Blob | null>(null)

const saving = ref(false)
const stage = ref('')
const saveError = ref<string | null>(null)

const confirmDeleteOpen = ref(false)
const deleting = ref(false)
const deleteError = ref<string | null>(null)

/** 投稿期内删除自己的作品：删完回会场页（没有活动信息就回我的主页） */
async function confirmDelete(): Promise<void> {
  confirmDeleteOpen.value = false
  const current = work.value
  if (!current) return

  deleting.value = true
  deleteError.value = null
  try {
    await deleteWorkSubmission(current)
    const slug = event.value?.slug
    await router.replace(slug ? `/events/${slug}` : '/me')
  } catch (caught) {
    deleteError.value = caught instanceof Error ? caught.message : '删除作品失败'
  } finally {
    deleting.value = false
  }
}

const state = computed(() => (event.value ? deriveEventState(event.value, now.value) : null))
const canEditNow = computed(() => Boolean(state.value?.canSubmit))
const isOwner = computed(() => Boolean(session.userId) && work.value?.user_id === session.userId)

/** 每件文件当前生效的体积：选中了新文件就是新文件的，否则还是原来那份 */
const bytes = computed<Record<WorkFileRole, number>>(() => ({
  track: files.value.track?.size ?? work.value?.track_bytes ?? 0,
  chart: files.value.chart?.size ?? work.value?.chart_bytes ?? 0,
  bg: files.value.bg?.size ?? work.value?.bg_bytes ?? 0,
}))
const total = computed(() => bytes.value.track + bytes.value.chart + bytes.value.bg)

const chartTitle = computed(() => (chartMeta.value?.title ?? '').trim())
/** 换谱面时优先用新 maidata 的 &title，否则沿用原作品标题；works.title 限 60 字 */
const titleForSave = computed(() => {
  const next = files.value.chart ? chartTitle.value : ''
  return (next || work.value?.title || '').slice(0, 60)
})

const blockers = computed(() => {
  const list: string[] = []
  if (!work.value) return list
  if (!canEditNow.value) list.push('投稿期已结束，不能再修改作品')
  if (!isOwner.value) list.push('只有谱面作者本人可以修改作品')
  if (files.value.chart && chartTitle.value.length < 2) {
    list.push('maidata.txt 里没有可用的 &title')
  }
  if (total.value > MAX_TOTAL_BYTES) {
    list.push(`三件合计 ${formatBytes(total.value)}，超过 10 MB 上限`)
  }
  if (description.value.length > 300) list.push('作品简介不能超过 300 字')
  return list
})

const canSave = computed(
  () =>
    blockers.value.length === 0 &&
    !saving.value &&
    !checking.value.track &&
    !checking.value.chart &&
    !checking.value.bg,
)

async function load(currentId: string): Promise<void> {
  if (!currentId) return
  if (!isCloudBaseConfigured()) {
    loading.value = false
    return
  }

  loading.value = true
  loadError.value = null

  try {
    const found = await getWorkById(currentId)
    work.value = found
    if (!found) return
    description.value = found.description ?? ''
    event.value = await getEventById(found.event_id).catch(() => null)
  } catch (caught) {
    loadError.value = caught instanceof Error ? caught.message : '读取作品失败'
  } finally {
    loading.value = false
  }
}

async function onFileChange(role: WorkFileRole, picked: Event): Promise<void> {
  const input = picked.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  fileErrors.value[role] = null
  if (role === 'chart') chartMeta.value = null
  if (role === 'bg') thumbBlob.value = null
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
  if (!canSave.value || !work.value) return

  saving.value = true
  saveError.value = null

  try {
    await updateWorkSubmission({
      work: work.value,
      title: titleForSave.value,
      description: description.value.trim() || null,
      // 换了谱面才更新难度；没换就不动库里已有的
      difficulties: files.value.chart ? pickDifficultyLevels(chartMeta.value) : undefined,
      track: files.value.track,
      chart: files.value.chart,
      bg: files.value.bg,
      thumb: thumbBlob.value,
      onStage: (next) => {
        stage.value = next
      },
    })
    await router.replace(`/works/${work.value.id}`)
  } catch (caught) {
    saveError.value = caught instanceof Error ? caught.message : '保存失败，请稍后重试'
  } finally {
    saving.value = false
    stage.value = ''
  }
}

onMounted(() => void load(id.value))
watch([id, () => session.userId], ([value]) => void load(value))
</script>

<template>
  <section class="hero">
    <p class="hero__eyebrow">Edit</p>
    <h1 class="hero__title">修改作品</h1>
  </section>

  <p v-if="loadError" class="notice notice--error" role="status">{{ loadError }}</p>
  <p v-else-if="loading" class="notice" role="status">正在加载作品…</p>

  <section v-else-if="!work" class="panel panel--center">
    <h1 class="panel__title">找不到这件作品</h1>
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

  <section v-else-if="!isOwner" class="panel panel--center">
    <h1 class="panel__title">只有谱面作者本人可以修改作品</h1>
    <RouterLink class="btn" :to="`/works/${work.id}`">返回作品</RouterLink>
  </section>

  <section v-else-if="!canEditNow" class="panel panel--center">
    <h1 class="panel__title">投稿期已结束，不能再修改作品</h1>
    <RouterLink class="btn" :to="`/works/${work.id}`">返回作品</RouterLink>
  </section>

  <template v-else>
    <p v-if="saveError" class="notice notice--error" role="status">{{ saveError }}</p>

    <form class="apply-form apply-form--work" @submit.prevent="onSubmit">
      <section class="panel">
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
              :aria-label="`替换${FILE_HINTS[role].label}（${FILE_HINTS[role].expected}）`"
              @change="onFileChange(role, $event)"
            />
            <p v-if="checking[role]" class="field__hint">正在校验…</p>
            <p v-else-if="fileErrors[role]" class="field__error">{{ fileErrors[role] }}</p>
            <p v-else class="field__hint">{{ formatBytes(bytes[role]) }}</p>
          </div>
        </div>

        <p class="total-bar" :class="{ 'total-bar--over': total > MAX_TOTAL_BYTES }">
          已选合计 <strong>{{ formatBytes(total) }}</strong> / 10 MB，剩余
          {{ formatBytes(Math.max(0, MAX_TOTAL_BYTES - total)) }}
        </p>

        <div class="action-row">
          <button class="btn" type="submit" :disabled="!canSave">
            {{ saving ? stage || '保存中…' : '保存修改' }}
          </button>
          <RouterLink class="btn btn--ghost" :to="`/works/${work.id}`">返回作品</RouterLink>
        </div>
      </section>
    </form>

    <p v-if="deleteError" class="notice notice--error" role="status">{{ deleteError }}</p>

    <section class="panel" aria-labelledby="delete-work-title">
      <h2 id="delete-work-title" class="panel__title">删除作品</h2>
      <p class="panel__text">
        会连同三件套与缩略图一起删除，已收到的评价也会一并消失，且不可恢复。
      </p>
      <div class="action-row">
        <button
          class="btn btn--red"
          type="button"
          :disabled="deleting"
          @click="confirmDeleteOpen = true"
        >
          <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 6h18" />
            <path d="M8 6V4h8v2" />
            <path d="M19 6l-1 14H6L5 6" />
            <path d="M10 11v6M14 11v6" />
          </svg>
          {{ deleting ? '删除中…' : '删除作品' }}
        </button>
      </div>
    </section>

    <ConfirmDialog
      v-if="confirmDeleteOpen"
      :title="`删除《${work.title}》？`"
      message="会连同三件套与缩略图一起删除，已收到的评价也会一并消失，且不可恢复。"
      confirm-label="删除作品"
      danger
      @confirm="confirmDelete"
      @cancel="confirmDeleteOpen = false"
    />
  </template>
</template>
