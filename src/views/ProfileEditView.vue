<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRouter } from 'vue-router'

import ConfirmDialog from '@/components/ConfirmDialog.vue'
import ImageCropDialog from '@/components/ImageCropDialog.vue'
import { cloudbaseConfigError, isCloudBaseConfigured } from '@/lib/cloudbase'
import { getProfileRecord, updateProfile } from '@/lib/rdb'
import {
  uploadProfileAvatar,
  uploadProfileBanner,
  validateCover,
  validateCoverType,
} from '@/lib/storage'
import { useSessionStore } from '@/stores/session'

type CropTarget = 'avatar' | 'banner'

const router = useRouter()
const session = useSessionStore()

const loading = ref(true)
const saving = ref(false)
const uploadingAvatar = ref(false)
const uploadingBanner = ref(false)
const error = ref<string | null>(cloudbaseConfigError?.message ?? null)
const avatarError = ref<string | null>(null)
const bannerError = ref<string | null>(null)

const displayName = ref('')
const bio = ref('')
const avatarUrl = ref('')
const bannerUrl = ref('')

const cropSrc = ref<string | null>(null)
const confirmRemoveBanner = ref(false)
const cropName = ref('crop.webp')
const cropTarget = ref<CropTarget>('banner')
const avatarDrag = ref(false)
const bannerDrag = ref(false)

const avatarSrc = computed(() => avatarUrl.value || session.avatarUrl)

const initial = computed(() =>
  (displayName.value.trim() || session.displayName || '?').slice(0, 1).toUpperCase(),
)

const canSave = computed(
  () =>
    displayName.value.trim().length >= 1 &&
    displayName.value.trim().length <= 30 &&
    bio.value.length <= 200 &&
    !saving.value &&
    !uploadingAvatar.value &&
    !uploadingBanner.value &&
    !cropSrc.value,
)

function openCrop(file: File, target: CropTarget): void {
  const typeError = validateCoverType(file)
  if (typeError) {
    if (target === 'avatar') avatarError.value = typeError
    else bannerError.value = typeError
    return
  }

  if (cropSrc.value) URL.revokeObjectURL(cropSrc.value)
  cropTarget.value = target
  cropSrc.value = URL.createObjectURL(file)
  cropName.value = `${file.name.replace(/\.[^.]+$/, '') || target}.webp`
}

function closeCrop(): void {
  if (cropSrc.value) URL.revokeObjectURL(cropSrc.value)
  cropSrc.value = null
}

function removeBanner(): void {
  bannerUrl.value = ''
  confirmRemoveBanner.value = false
}

async function uploadAvatarFile(file: File): Promise<void> {
  avatarError.value = validateCover(file)
  if (avatarError.value) return

  uploadingAvatar.value = true
  try {
    avatarUrl.value = await uploadProfileAvatar(file)
  } catch (caught) {
    avatarError.value = caught instanceof Error ? caught.message : '头像上传失败'
  } finally {
    uploadingAvatar.value = false
  }
}

async function uploadBannerFile(file: File): Promise<void> {
  bannerError.value = validateCover(file)
  if (bannerError.value) return

  uploadingBanner.value = true
  try {
    bannerUrl.value = await uploadProfileBanner(file)
  } catch (caught) {
    bannerError.value = caught instanceof Error ? caught.message : '背景图上传失败'
  } finally {
    uploadingBanner.value = false
  }
}

async function onCropConfirm(file: File): Promise<void> {
  const target = cropTarget.value
  closeCrop()
  if (target === 'avatar') await uploadAvatarFile(file)
  else await uploadBannerFile(file)
}

function onAvatarChange(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) openCrop(file, 'avatar')
}

function onAvatarDrop(event: DragEvent): void {
  avatarDrag.value = false
  const file = event.dataTransfer?.files?.[0]
  if (!file) {
    avatarError.value = '没有读到拖入的文件，请再试一次'
    return
  }
  openCrop(file, 'avatar')
}

function onAvatarDragLeave(event: DragEvent): void {
  const next = event.relatedTarget as Node | null
  if (next && (event.currentTarget as HTMLElement).contains(next)) return
  avatarDrag.value = false
}

function onBannerChange(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) openCrop(file, 'banner')
}

function onBannerDrop(event: DragEvent): void {
  bannerDrag.value = false
  const file = event.dataTransfer?.files?.[0]
  if (!file) {
    bannerError.value = '没有读到拖入的文件，请再试一次'
    return
  }
  openCrop(file, 'banner')
}

function onBannerDragLeave(event: DragEvent): void {
  const next = event.relatedTarget as Node | null
  if (next && (event.currentTarget as HTMLElement).contains(next)) return
  bannerDrag.value = false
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
      avatarUrl.value = record.avatar_url ?? ''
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
      avatarUrl: avatarUrl.value || null,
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

      <div class="field">
        <span class="field__label">头像</span>
        <div class="avatar-field">
          <label
            class="avatar-drop"
            :class="{ 'cover-drop--active': avatarDrag }"
            @dragenter.prevent="avatarDrag = true"
            @dragover.prevent="avatarDrag = true"
            @dragleave="onAvatarDragLeave"
            @drop.prevent="onAvatarDrop"
          >
            <input
              class="cover-drop__input"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              aria-label="上传头像"
              @change="onAvatarChange"
            />
            <img v-if="avatarSrc" class="avatar-drop__img" :src="avatarSrc" alt="头像预览" />
            <span v-else class="avatar-drop__placeholder" aria-hidden="true">{{ initial }}</span>
            <span class="avatar-drop__overlay" aria-hidden="true">更换</span>
          </label>
          <p class="field__hint">点击头像或把图片拖到上面更换（会在线裁剪为 1:1）</p>
        </div>
        <span v-if="uploadingAvatar" class="field__hint">正在上传…</span>
        <span v-if="avatarError" class="field__error">{{ avatarError }}</span>
      </div>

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
          :class="{ 'cover-drop--active': bannerDrag }"
          @dragenter.prevent="bannerDrag = true"
          @dragover.prevent="bannerDrag = true"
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
        <span v-if="uploadingBanner" class="field__hint">正在上传…</span>
        <span v-if="bannerError" class="field__error">{{ bannerError }}</span>
        <div v-if="bannerUrl" class="action-row">
          <button class="btn btn--ghost" type="button" @click="confirmRemoveBanner = true">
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
    :aspect="cropTarget === 'avatar' ? 1 : 3"
    :heading="cropTarget === 'avatar' ? '裁剪头像（1:1）' : '裁剪主页背景图（3:1）'"
    :max-output-width="cropTarget === 'avatar' ? 512 : 1600"
    :file-name="cropName"
    @confirm="onCropConfirm"
    @cancel="closeCrop"
  />

  <ConfirmDialog
    v-if="confirmRemoveBanner"
    title="移除主页背景图"
    message="移除后需要点击「保存」才会生效，生效后可以直接重新上传。"
    confirm-label="移除背景图"
    danger
    @confirm="removeBanner"
    @cancel="confirmRemoveBanner = false"
  />
</template>