<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import ConfirmDialog from '@/components/ConfirmDialog.vue'
import ImageCropDialog from '@/components/ImageCropDialog.vue'
import { useSessionStore } from '@/stores/session'
import {
  COMPETITION_TYPES,
  EVENT_FORMATS,
  fromLocalInput,
  slugify,
  toLocalInput,
} from '@/lib/eventOptions'
import { renderMarkdown } from '@/lib/markdown'
import {
  getEventBySlug,
  getEventWorkCount,
  submitEventRequest,
  updateEventDirect,
  type EventFormat,
  type EventRecord,
  type EventRequestPayload,
} from '@/lib/rdb'
import { uploadEventCover, validateCover, validateCoverType } from '@/lib/storage'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()

const editSlug = computed(() =>
  route.name === 'event-edit' ? String(route.params.slug ?? '') : '',
)
const isEdit = computed(() => Boolean(editSlug.value))

const source = ref<EventRecord | null>(null)
const loading = ref(isEdit.value)
const submitting = ref(false)
const uploading = ref(false)
const error = ref<string | null>(null)
const coverError = ref<string | null>(null)

/** 该届已收到的投稿数：≥1 之后赛制与比赛类型锁定（数据库触发器同样会拦） */
const workCount = ref(0)
const formatLocked = computed(() => isEdit.value && workCount.value > 0)

const form = ref({
  title: '',
  subtitle: '',
  coverUrl: '',
  rulesMd: '',
  signupOpensAt: '',
  submitOpensAt: '',
  signupClosesAt: '',
  submitClosesAt: '',
  ratingClosesAt: '',
  competitionType: 'chart_creation',
  format: 'solo_normal' as EventFormat,
  isInvitational: false,
  inviteText: '',
})

const showPreview = ref(false)
const previewHtml = computed(() => (form.value.rulesMd ? renderMarkdown(form.value.rulesMd) : ''))

const dragActive = ref(false)

const inviteAccounts = computed(() =>
  form.value.inviteText
    .split(/[\n,，;；]/)
    .map((item) => item.trim())
    .filter(Boolean),
)

const timeOrderValid = computed(() => {
  const times = [
    form.value.signupOpensAt,
    form.value.submitOpensAt,
    form.value.signupClosesAt,
    form.value.submitClosesAt,
    form.value.ratingClosesAt,
  ].map((value) => (value ? new Date(value).getTime() : 0))

  if (times.some((value) => value === 0)) return false
  return times.every((value, index) => index === 0 || times[index - 1] <= value)
})

const canSubmit = computed(
  () =>
    form.value.title.trim().length >= 2 &&
    form.value.title.trim().length <= 60 &&
    Boolean(form.value.coverUrl) &&
    timeOrderValid.value &&
    (!form.value.isInvitational || inviteAccounts.value.length > 0) &&
    !submitting.value &&
    !uploading.value,
)

/** 选好 / 拖入图片后先进入裁剪对话框，确认 16:9 裁剪结果才真正上传 */
const cropSrc = ref<string | null>(null)
const cropFileName = ref('cover.webp')

function openCrop(file: File): void {
  coverError.value = validateCoverType(file)
  if (coverError.value) return

  if (cropSrc.value) URL.revokeObjectURL(cropSrc.value)
  cropSrc.value = URL.createObjectURL(file)
  cropFileName.value = `${file.name.replace(/\.[^.]+$/, '') || 'cover'}.webp`
}

function closeCrop(): void {
  if (cropSrc.value) URL.revokeObjectURL(cropSrc.value)
  cropSrc.value = null
}

async function uploadCoverFile(file: File): Promise<void> {
  coverError.value = validateCover(file)
  if (coverError.value) return

  uploading.value = true
  try {
    form.value.coverUrl = await uploadEventCover(file)
  } catch (caught) {
    coverError.value = caught instanceof Error ? caught.message : '封面上传失败'
  } finally {
    uploading.value = false
  }
}

async function onCropConfirm(file: File): Promise<void> {
  closeCrop()
  await uploadCoverFile(file)
}

function onCoverChange(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) openCrop(file)
}

function onCoverDrop(event: DragEvent): void {
  dragActive.value = false
  const file = event.dataTransfer?.files?.[0]
  if (!file) {
    coverError.value = '没有读到拖入的文件，请再试一次'
    return
  }
  openCrop(file)
}

function onCoverDragLeave(event: DragEvent): void {
  const next = event.relatedTarget as Node | null
  if (next && (event.currentTarget as HTMLElement).contains(next)) return
  dragActive.value = false
}

async function onSubmit(): Promise<void> {
  if (!canSubmit.value) return
  const userId = session.userId
  if (!userId) {
    error.value = '请先用 GitHub 登录'
    return
  }

  submitting.value = true
  error.value = null

  const payload: EventRequestPayload = {
    title: form.value.title.trim(),
    subtitle: form.value.subtitle.trim(),
    cover_url: form.value.coverUrl,
    rules_md: form.value.rulesMd,
    signup_opens_at: fromLocalInput(form.value.signupOpensAt),
    submit_opens_at: fromLocalInput(form.value.submitOpensAt),
    signup_closes_at: fromLocalInput(form.value.signupClosesAt),
    submit_closes_at: fromLocalInput(form.value.submitClosesAt),
    rating_closes_at: fromLocalInput(form.value.ratingClosesAt),
    competition_type: form.value.competitionType,
    format: form.value.format,
    is_invitational: form.value.isInvitational,
    invite_accounts: form.value.isInvitational ? inviteAccounts.value : [],
  }

  try {
    if (isEdit.value && source.value) {
      await updateEventDirect(source.value.id, payload)
      router.push(`/events/${source.value.slug}`)
    } else {
      payload.slug = slugify(payload.title)
      await submitEventRequest({
        kind: 'create',
        requesterId: userId,
        targetEventId: null,
        payload,
      })
      router.push('/events')
    }
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '提交失败'
  } finally {
    submitting.value = false
  }
}

const confirmDeleteOpen = ref(false)
const deleting = ref(false)
const deleteError = ref<string | null>(null)

/** 申请删除活动：提交申请后回会场页（仍需管理员审核） */
async function confirmDelete(): Promise<void> {
  confirmDeleteOpen.value = false
  const target = source.value
  const userId = session.userId
  if (!target || !userId) return

  deleting.value = true
  deleteError.value = null
  try {
    await submitEventRequest({
      kind: 'delete',
      requesterId: userId,
      targetEventId: target.id,
      payload: {
        title: target.title,
        signup_opens_at: target.signup_opens_at,
        submit_opens_at: target.submit_opens_at,
        signup_closes_at: target.signup_closes_at,
        submit_closes_at: target.submit_closes_at,
        rating_closes_at: target.rating_closes_at,
      },
    })
    await router.push(`/events/${target.slug}`)
  } catch (caught) {
    deleteError.value = caught instanceof Error ? caught.message : '提交删除申请失败'
  } finally {
    deleting.value = false
  }
}

/** 深链打开编辑页时先等 session.init() 出结果，否则 userId / isAdmin 还是空的 */
function waitForSession(): Promise<void> {
  if (!session.initializing) return Promise.resolve()

  return new Promise((resolve) => {
    const stop = watch(
      () => session.initializing,
      (value) => {
        if (value) return
        stop()
        resolve()
      },
      { immediate: true },
    )
  })
}

onMounted(async () => {
  if (!isEdit.value) return

  try {
    await waitForSession()

    if (!session.userId) {
      error.value = '请先用 GitHub 登录后再修改活动'
      return
    }

    const event = await getEventBySlug(editSlug.value)
    if (!event) {
      error.value = '找不到要修改的活动'
      return
    }

    if (event.owner_id !== session.userId && !session.isAdmin) {
      error.value = '只有活动主催或站点管理员可以修改这届活动'
      return
    }

    source.value = event
    form.value = {
      title: event.title,
      subtitle: event.subtitle ?? '',
      coverUrl: event.cover_url ?? '',
      rulesMd: event.rules_md ?? '',
      signupOpensAt: toLocalInput(event.signup_opens_at),
      submitOpensAt: toLocalInput(event.submit_opens_at),
      signupClosesAt: toLocalInput(event.signup_closes_at),
      submitClosesAt: toLocalInput(event.submit_closes_at),
      ratingClosesAt: toLocalInput(event.rating_closes_at),
      competitionType: event.competition_type,
      format: event.format,
      isInvitational: event.is_invitational,
      inviteText: (event.invite_accounts ?? []).join('\n'),
    }

    try {
      workCount.value = await getEventWorkCount(event.id)
    } catch {
      workCount.value = 0
    }
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '读取活动失败'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <section class="hero">
    <p class="hero__eyebrow">{{ isEdit ? 'Edit Event' : 'New Event' }}</p>
    <h1 class="hero__title">{{ isEdit ? '修改活动' : '申请创建活动' }}</h1>
  </section>

  <p v-if="error" class="notice notice--error" role="status">{{ error }}</p>
  <p v-else-if="loading" class="notice" role="status">正在读取活动…</p>

  <p v-if="!session.user" class="notice" role="status">请先用 GitHub 登录后再提交申请。</p>

  <form v-else class="apply-form" @submit.prevent="onSubmit">
    <section class="panel">
      <h2 class="panel__title">基本信息</h2>

      <label class="field">
        <span class="field__label">活动标题 <em>*</em></span>
        <input v-model="form.title" class="field__input" type="text" maxlength="60" required />
        <span class="field__hint">{{ form.title.length }}/60</span>
      </label>

      <label class="field">
        <span class="field__label">副标题（可选）</span>
        <input v-model="form.subtitle" class="field__input" type="text" maxlength="80" />
      </label>

      <div class="field">
        <span class="field__label">活动封面 <em>*</em></span>
        <label
          class="cover-drop"
          :class="{ 'cover-drop--active': dragActive }"
          @dragenter.prevent="dragActive = true"
          @dragover.prevent="dragActive = true"
          @dragleave="onCoverDragLeave"
          @drop.prevent="onCoverDrop"
        >
          <input
            class="cover-drop__input"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label="上传活动封面"
            @change="onCoverChange"
          />
          <img
            v-if="form.coverUrl"
            class="cover-drop__preview"
            :src="form.coverUrl"
            alt="活动封面预览"
          />
          <span v-else class="cover-drop__placeholder">
            点击选择图片，或把图片拖进这个框（16:9 · PNG / JPG / WebP · ≤ 2 MB）
          </span>
        </label>
        <span v-if="uploading" class="field__hint">正在上传…</span>
        <span v-if="coverError" class="field__error">{{ coverError }}</span>
      </div>
    </section>

    <section class="panel">
      <h2 class="panel__title">活动详情（支持 Markdown）</h2>
      <textarea
        v-model="form.rulesMd"
        class="field__input field__input--area"
        rows="10"
        placeholder="## 活动说明&#10;&#10;- 参赛要求&#10;- 评分规则"
      ></textarea>
      <div class="action-row">
        <button class="btn btn--ghost" type="button" @click="showPreview = !showPreview">
          {{ showPreview ? '收起预览' : '预览渲染效果' }}
        </button>
      </div>
      <!-- eslint-disable-next-line vue/no-v-html -- markdown-it 已关闭 html -->
      <div v-if="showPreview && previewHtml" class="prose" v-html="previewHtml"></div>
    </section>

    <section class="panel">
      <h2 class="panel__title">时间点</h2>
      <p class="panel__text">
        五个时间点必须按顺序填写：报名开始 ≤ 投稿开始 ≤ 报名结束 ≤ 投稿截止 ≤ 评分截止。
      </p>

      <div class="field-grid">
        <label class="field">
          <span class="field__label">① 报名开始 <em>*</em></span>
          <input v-model="form.signupOpensAt" class="field__input" type="datetime-local" required />
        </label>
        <label class="field">
          <span class="field__label">② 投稿开始 <em>*</em></span>
          <input v-model="form.submitOpensAt" class="field__input" type="datetime-local" required />
        </label>
        <label class="field">
          <span class="field__label">③ 报名结束 <em>*</em></span>
          <input
            v-model="form.signupClosesAt"
            class="field__input"
            type="datetime-local"
            required
          />
        </label>
        <label class="field">
          <span class="field__label">④ 投稿截止 <em>*</em></span>
          <input
            v-model="form.submitClosesAt"
            class="field__input"
            type="datetime-local"
            required
          />
        </label>
        <label class="field">
          <span class="field__label">⑤ 评分截止 <em>*</em></span>
          <input
            v-model="form.ratingClosesAt"
            class="field__input"
            type="datetime-local"
            required
          />
        </label>
      </div>

      <span v-if="!timeOrderValid" class="field__error">五个时间点必须按顺序填写</span>
    </section>

    <section class="panel">
      <h2 class="panel__title">赛制</h2>

      <p v-if="formatLocked" class="notice" role="status">
        该活动已收到 {{ workCount }} 件投稿，比赛类型与赛制形式已锁定，不能再修改。
      </p>

      <label class="field">
        <span class="field__label">比赛类型</span>
        <select v-model="form.competitionType" class="field__input" :disabled="formatLocked">
          <option v-for="item in COMPETITION_TYPES" :key="item.value" :value="item.value">
            {{ item.label }}
          </option>
        </select>
      </label>

      <div class="field" role="radiogroup" aria-labelledby="format-label">
        <span id="format-label" class="field__label">赛制形式</span>
        <div class="radio-list">
          <label
            v-for="item in EVENT_FORMATS"
            :key="item.value"
            class="radio-list__item"
            :class="{ 'radio-list__item--active': form.format === item.value }"
          >
            <input
              v-model="form.format"
              type="radio"
              :value="item.value"
              :disabled="formatLocked"
            />
            <svg
              v-if="item.value === 'solo_normal'"
              class="radio-list__icon"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
            </svg>
            <svg
              v-else-if="item.value === 'solo_no_name'"
              class="radio-list__icon"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1" />
              <path d="M3 3l18 18" />
            </svg>
            <svg v-else class="radio-list__icon" viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="9" cy="8" r="3.4" />
              <path d="M2.5 20v-1a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v1" />
              <circle cx="17.5" cy="9.5" r="2.6" />
              <path d="M17.5 15a4.5 4.5 0 0 1 4.5 4.5V20" />
            </svg>
            <span>
              <strong>{{ item.label }}</strong>
              <small>{{ item.hint }}</small>
            </span>
          </label>
        </div>
      </div>

      <label class="field field--inline">
        <input v-model="form.isInvitational" type="checkbox" />
        <span>这是邀请赛</span>
      </label>

      <label v-if="form.isInvitational" class="field">
        <span class="field__label">受邀选手 UID <em>*</em></span>
        <textarea
          v-model="form.inviteText"
          class="field__input field__input--area"
          rows="5"
          placeholder="每行一个本站用户 UID，也可以用逗号分隔"
        ></textarea>
        <span class="field__hint">已识别 {{ inviteAccounts.length }} 个 UID</span>
      </label>
    </section>

    <section class="panel">
      <h2 class="panel__title">提交</h2>
      <p v-if="isEdit" class="panel__text">保存后立即生效，无需管理员审核。</p>
      <p v-else class="panel__text">提交后状态为「待审核」，站点管理员通过后才会出现在活动列表。</p>
      <div class="action-row">
        <button class="btn" type="submit" :disabled="!canSubmit">
          {{ submitting ? '提交中…' : isEdit ? '保存修改' : '提交创建申请' }}
        </button>
      </div>
    </section>
  </form>

  <template v-if="session.user && isEdit && source">
    <p v-if="deleteError" class="notice notice--error" role="status">{{ deleteError }}</p>

    <section class="panel" aria-labelledby="delete-event-title">
      <h2 id="delete-event-title" class="panel__title">申请删除活动</h2>
      <p class="panel__text">提交后需要站点管理员审核通过才会下架；审核期间线上内容不变。</p>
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
          {{ deleting ? '提交中…' : '申请删除' }}
        </button>
      </div>
    </section>
  </template>

  <ConfirmDialog
    v-if="confirmDeleteOpen && source"
    title="申请删除活动"
    :message="`确定申请删除「${source.title}」？提交后需要站点管理员审核通过。`"
    confirm-label="申请删除"
    danger
    @confirm="confirmDelete"
    @cancel="confirmDeleteOpen = false"
  />

  <ImageCropDialog
    v-if="cropSrc"
    :src="cropSrc"
    heading="裁剪活动封面（16:9）"
    :file-name="cropFileName"
    @confirm="onCropConfirm"
    @cancel="closeCrop"
  />
</template>
