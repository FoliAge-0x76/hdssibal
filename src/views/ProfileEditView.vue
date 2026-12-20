<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import ImageCropDialog from '@/components/ImageCropDialog.vue'
import { cloudbaseConfigError, isCloudBaseConfigured } from '@/lib/cloudbase'
import { getProfileRecord, updateProfile } from '@/lib/rdb'
import { uploadProfileBanner, validateCover, validateCoverType } from '@/lib/storage'
import { useSessionStore } from '@/stores/session'

const router = useRouter()
const session = useSessionStore()

const loading = ref(true)
const saving = ref(false)
const uploading = ref(false)
const error = ref<string | null>(cloudbaseConfigError?.message ?? null)
const bannerError = ref<string | null>(null)

const displayName = ref('')
const bio = ref('')
const bannerUrl = ref('')

const cropSrc = ref<string | null>(null)
const cropName = ref('banner.webp')
const dragActive = ref(false)

const canSave = computed(
  () =>
    displayName.value.trim().length >= 1 &&
    displayName.value.trim().length <= 30 &&
    bio.value.length <= 200 &&
    !saving.value &&
    !uploading.value &&
    !cropSrc.value,
)

function openCrop(file: File): void {
  bannerError.value = validateCoverType(file)
  if (bannerError.value) return

  if (cropSrc.value) URL.revokeObjectURL(cropSrc.value)
  cropSrc.value = URL.createObjectURL(file)
  cropName.value = `${file.name.replace(/\.[^.]+$/, '') || 'banner'}.webp`
}

function closeCrop(): void {
  if (cropSrc.value) URL.revokeObjectURL(cropSrc.value)
  cropSrc.value = null
}

async function uploadBannerFile(file: File): Promise<void> {
  bannerError.value = validateCover(file)
  if (bannerError.value) return

  uploading.value = true
  try {
    bannerUrl.value = await uploadProfileBanner(file)
  } catch (caught) {
    bannerError.value = caught instanceof Error ? caught.message : '背景图上传失败'
  } finally {
    uploading.value = false
  }
}

async function onCropConfirm(file: File): Promise<void> {
  closeCrop()
  await uploadBannerFile(file)
}

function onBannerChange(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) openCrop(file)
}

function onBannerDrop(event: DragEvent): void {
  dragActive.value = false
  const file = event.dataTransfer?.files?.[0]
  if (!file) {
    bannerError.value = '没有读到拖入的文件，请再试一次'
    return
  }
  openCrop(file)
}

function onBannerDragLeave(event: DragEvent): void {
  const next = event.relatedTarget as Node | null
  if (next && (event.currentTarget as HTMLElement).contains(next)) return
  dragActive.value = false
}

async function load(): Promise<void> {
  if (!isCloudBaseConfigured()) {
    loading.value = false
    return
  }

  const userId = session.userId
  if (!userId) {
    loading.value = false
    return
  }

  loading.value = true
  error.value = null
  try {
    const record = await getProfileRecord(userId)
    if (record) {
      displayName.value = record.display_name
      bio.value = record.bio ?? ''
      bannerUrl.value = record.banner_url ?? ''
    }
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '读取个人资料失败'
  } finally {
    loading.value = false
  }
}

async function save(): Promise<void> {
  const userId = session.userId
  if (!userId || !canSave.value) return

  saving.value = true
  error.value = null
  try {
    await updateProfile(userId, {
      displayName: displayName.value.trim(),
      bio: bio.value.trim() || null,
      bannerUrl: bannerUrl.value || null,
    })
    await session.refreshProfile()
    router.push('/me')
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '保存个人资料失败'
  } finally {
    saving.value = false
  }
}

onMounted(() => void load())
watch(() => session.userId, () => void load())
</script>

<template>
  <section class="hero">
    <p class="hero__eyebrow">Profile</p>
    <h1 class="hero__title">编辑个人资料</h1>
  </section>

  <p v-if="error" class="notice notice--error" role="status">{{ error }}</p>
  <p v-else-if="session.initializing" class="notice" role="status">正在确认登录状态…</p>

  <section v-else-if="!session.user" class="panel panel--center">
    <h2 class="panel__title">登录后编辑个人资料</h2>
    <button
      class="btn"
      type="button"
      :disabled="!session.configured || session.initializing || session.pending"
      @click="session.signInWithGitHub()"
    >
      使用 GitHub 登录
    </button>
  </section>

  <p v-else-if="loading" class="notice" role="status">正在读取个人资料…</p>

  <form v-else class="apply-form" @submit.prevent="save">
    <section class="panel">
      <h2 class="panel__title">基本资料</h2>

      <label class="field">
        <span class="field__label">昵称 <em>*</em></span>
        <input
          v-model="displayName"
          class="field__input"
          type="text"
          maxlength="30"
          required
        />
        <span class="field__hint">{{ displayName.length }}/30</span>
      </label>

      <label class="field">
        <span class="field__label">个人介绍</span>
        <textarea
          v-model="bio"
          class="field__input field__input--area"
          rows="4"
          maxlength="200"
          placeholder="介绍一下自己…"
        ></textarea>
        <span class="field__hint">{{ bio.length }}/200</span>
      </label>
    </section>

    <section class="panel">
      <h2 class="panel__title">主页背景图</h2>
      <div class="field">
        <label
          class="cover-drop cover-drop--banner"
          :class="{ 'cover-drop--active': dragActive }"
          @dragenter.prevent="dragActive = true"
          @dragover.prevent="dragActive = true"
          @dragleave="onBannerDragLeave"
          @drop.prevent="onBannerDrop"
        >
          <input
            class="cover-drop__input"
            type="file"
            accept="image/png,image/jpeg,image/webp"
            aria-label="上传主页背景图"
            @change="onBannerChange"
          />
          <img
            v-if="bannerUrl"
            class="cover-drop__preview"
            :src="bannerUrl"
            alt="主页背景图预览"
          />
          <span v-else class="cover-drop__placeholder">
            点击选择图片，或把图片拖进这个框（会在线裁剪为 3:1）
          </span>
        </label>
        <span v-if="uploading" class="field__hint">正在上传…</span>
        <span v-if="bannerError" class="field__error">{{ bannerError }}</span>
        <div v-if="bannerUrl" class="action-row">
          <button class="btn btn--ghost" type="button" @click="bannerUrl = ''">
            移除背景图
          </button>
        </div>
      </div>
    </section>

    <div class="action-row">
      <button class="btn" type="submit" :disabled="!canSave">
        {{ saving ? '保存中…' : '保存' }}
      </button>
      <RouterLink class="btn btn--ghost" to="/me">取消</RouterLink>
    </div>
  </form>

  <ImageCropDialog
    v-if="cropSrc"
    :src="cropSrc"
    :aspect="3"
    heading="裁剪主页背景图（3:1）"
    :file-name="cropName"
    @confirm="onCropConfirm"
    @cancel="closeCrop"
  />
</template>