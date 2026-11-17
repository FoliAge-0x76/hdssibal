<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

import { useSessionStore } from '@/stores/session'
import { COMPETITION_TYPES, EVENT_FORMATS, fromLocalInput, slugify, toLocalInput } from '@/lib/eventOptions'
import { renderMarkdown } from '@/lib/markdown'
import {
  getEventBySlug,
  submitEventRequest,
  type EventFormat,
  type EventRecord,
  type EventRequestPayload,
  type EventRequestKind,
} from '@/lib/rdb'
import { uploadEventCover, validateCover } from '@/lib/storage'

const route = useRoute()
const router = useRouter()
const session = useSessionStore()

const editSlug = computed(() => (route.name === 'event-edit' ? String(route.params.slug ?? '') : ''))
const isEdit = computed(() => Boolean(editSlug.value))

const source = ref<EventRecord | null>(null)
const loading = ref(isEdit.value)
const submitting = ref(false)
const uploading = ref(false)
const error = ref<string | null>(null)
const coverError = ref<string | null>(null)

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

function missingHints(): string[] {
  const hints: string[] = []
  const title = form.value.title.trim()
  if (title.length < 2 || title.length > 60) hints.push('活动标题需为 2–60 字')
  if (!form.value.coverUrl) hints.push('请上传活动封面')
  if (!timeOrderValid.value) hints.push('五个时间点必须按顺序填写')
  if (form.value.isInvitational && inviteAccounts.value.length === 0) {
    hints.push('邀请赛需填写至少一个受邀账号')
  }
  return hints
}

async function onCoverChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  coverError.value = validateCover(file)
  if (coverError.value) {
    input.value = ''
    return
  }

  uploading.value = true
  try {
    form.value.coverUrl = await uploadEventCover(file)
  } catch (caught) {
    coverError.value = caught instanceof Error ? caught.message : '封面上传失败'
  } finally {
    uploading.value = false
  }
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

  const kind: EventRequestKind = isEdit.value ? 'update' : 'create'
  if (!isEdit.value) payload.slug = slugify(payload.title)

  try {
    await submitEventRequest({
      kind,
      requesterId: userId,
      targetEventId: isEdit.value ? (source.value?.id ?? null) : null,
      payload,
    })
    router.push(isEdit.value && source.value ? `/events/${source.value.slug}` : '/events')
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '提交申请失败'
  } finally {
    submitting.value = false
  }
}

onMounted(async () => {
  if (!isEdit.value) return

  try {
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
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '读取活动失败'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <section class="hero">
    <p class="hero__eyebrow">{{ isEdit ? 'Edit Request' : 'New Event' }}</p>
    <h1 class="hero__title">{{ isEdit ? '申请修改活动' : '申请创建活动' }}</h1>
    <p class="hero__lead">
      提交后由站点管理员审核，<strong>通过后才会出现在活动列表</strong>。审核期间的改动不会影响线上内容。
    </p>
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
        <div class="cover-upload">
          <img v-if="form.coverUrl" class="cover-upload__preview" :src="form.coverUrl" alt="活动封面预览" />
          <div v-else class="cover-upload__placeholder">建议 16:9 · PNG / JPG / WebP · ≤ 2 MB</div>
        </div>
        <input type="file" accept="image/png,image/jpeg,image/webp" @change="onCoverChange" />
        <label class="field">
          <span class="field__label">或直接填写图片地址</span>
          <input
            v-model.trim="form.coverUrl"
            class="field__input"
            type="url"
            placeholder="https://…/cover.png"
          />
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
      <p class="panel__text">五个时间点必须按顺序填写：报名开始 ≤ 投稿开始 ≤ 报名结束 ≤ 投稿截止 ≤ 评分截止。</p>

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
          <input v-model="form.signupClosesAt" class="field__input" type="datetime-local" required />
        </label>
        <label class="field">
          <span class="field__label">④ 投稿截止 <em>*</em></span>
          <input v-model="form.submitClosesAt" class="field__input" type="datetime-local" required />
        </label>
        <label class="field">
          <span class="field__label">⑤ 评分截止 <em>*</em></span>
          <input v-model="form.ratingClosesAt" class="field__input" type="datetime-local" required />
        </label>
      </div>

      <span v-if="!timeOrderValid" class="field__error">五个时间点必须按顺序填写</span>
    </section>

    <section class="panel">
      <h2 class="panel__title">赛制</h2>

      <label class="field">
        <span class="field__label">比赛类型</span>
        <select v-model="form.competitionType" class="field__input">
          <option v-for="item in COMPETITION_TYPES" :key="item.value" :value="item.value">
            {{ item.label }}
          </option>
        </select>
      </label>

      <fieldset class="field">
        <legend class="field__label">赛制形式</legend>
        <div class="radio-list">
          <label v-for="item in EVENT_FORMATS" :key="item.value" class="radio-list__item">
            <input v-model="form.format" type="radio" :value="item.value" />
            <span>
              <strong>{{ item.label }}</strong>
              <small>{{ item.hint }}</small>
            </span>
          </label>
        </div>
      </fieldset>

      <label class="field field--inline">
        <input v-model="form.isInvitational" type="checkbox" />
        <span>这是邀请赛</span>
      </label>

      <label v-if="form.isInvitational" class="field">
        <span class="field__label">受邀账号名单 <em>*</em></span>
        <textarea
          v-model="form.inviteText"
          class="field__input field__input--area"
          rows="5"
          placeholder="每行一个 GitHub 用户名，也可以用逗号分隔"
        ></textarea>
        <span class="field__hint">已识别 {{ inviteAccounts.length }} 个账号</span>
      </label>
    </section>

    <section class="panel">
      <h2 class="panel__title">提交</h2>
      <p class="panel__text">提交后状态为「待审核」，站点管理员通过后才会出现在活动列表。</p>
      <ul v-if="missingHints().length" class="state-list">
        <li v-for="hint in missingHints()" :key="hint">
          <span class="badge">待补</span>
          <span>{{ hint }}</span>
        </li>
      </ul>
      <div class="action-row">
        <button class="btn" type="submit" :disabled="!canSubmit">
          {{ submitting ? '提交中…' : isEdit ? '提交修改申请' : '提交创建申请' }}
        </button>
      </div>
    </section>
  </form>
</template>
