<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'

const props = defineProps<{
  src: string
  /** 裁剪比例（宽 / 高），默认 16:9 */
  aspect?: number
  heading?: string
  fileName?: string
  /** 导出图片的最大宽度，默认 1600 */
  maxOutputWidth?: number
}>()

const emit = defineEmits<{
  (e: 'confirm', file: File): void
  (e: 'cancel'): void
}>()

const aspect = props.aspect && props.aspect > 0 ? props.aspect : 16 / 9
const heading = props.heading ?? '裁剪图片'
const maxOutputWidth =
  props.maxOutputWidth && props.maxOutputWidth > 0 ? props.maxOutputWidth : 1600
const MIN_SIZE = 48

type Rect = { x: number; y: number; w: number; h: number }

const stageEl = ref<HTMLElement | null>(null)
const imgEl = ref<HTMLImageElement | null>(null)
const loaded = ref(false)
const busy = ref(false)
const error = ref<string | null>(null)

/** 图片在舞台内的显示矩形（相对舞台左上角） */
const imageRect = reactive<Rect>({ x: 0, y: 0, w: 0, h: 0 })
/** 裁剪框（相对舞台左上角） */
const crop = reactive<Rect>({ x: 0, y: 0, w: 0, h: 0 })

const boxStyle = computed(() => ({
  left: `${crop.x}px`,
  top: `${crop.y}px`,
  width: `${crop.w}px`,
  height: `${crop.h}px`,
}))

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max))
}

function measureImage(): void {
  const img = imgEl.value
  const stage = stageEl.value
  if (!img || !stage || !img.naturalWidth) return

  const imgBox = img.getBoundingClientRect()
  const stageBox = stage.getBoundingClientRect()
  imageRect.x = imgBox.left - stageBox.left
  imageRect.y = imgBox.top - stageBox.top
  imageRect.w = imgBox.width
  imageRect.h = imgBox.height
}

function fitCropToImage(): void {
  if (!imageRect.w || !imageRect.h) return
  const width = Math.min(imageRect.w, imageRect.h * aspect)
  const height = width / aspect
  crop.w = width
  crop.h = height
  crop.x = imageRect.x + (imageRect.w - width) / 2
  crop.y = imageRect.y + (imageRect.h - height) / 2
}

function onImageLoad(): void {
  measureImage()
  fitCropToImage()
  loaded.value = true
}

function onResize(): void {
  if (!loaded.value) return
  measureImage()
  // 窗口尺寸变化后把裁剪框钳回图片范围内，保持比例
  crop.w = Math.min(crop.w, imageRect.w, imageRect.h * aspect)
  crop.h = crop.w / aspect
  crop.x = clamp(crop.x, imageRect.x, imageRect.x + imageRect.w - crop.w)
  crop.y = clamp(crop.y, imageRect.y, imageRect.y + imageRect.h - crop.h)
}

type DragState = { mode: 'move' | 'resize'; startX: number; startY: number; rect: Rect }
let drag: DragState | null = null

function onPointerDown(event: PointerEvent, mode: DragState['mode']): void {
  if (!loaded.value) return
  event.preventDefault()
  event.stopPropagation()
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  drag = { mode, startX: event.clientX, startY: event.clientY, rect: { ...crop } }
}

function onPointerMove(event: PointerEvent): void {
  if (!drag) return
  const dx = event.clientX - drag.startX
  const dy = event.clientY - drag.startY

  if (drag.mode === 'move') {
    crop.x = clamp(drag.rect.x + dx, imageRect.x, imageRect.x + imageRect.w - crop.w)
    crop.y = clamp(drag.rect.y + dy, imageRect.y, imageRect.y + imageRect.h - crop.h)
    return
  }

  const maxWidth = Math.min(
    imageRect.x + imageRect.w - drag.rect.x,
    (imageRect.y + imageRect.h - drag.rect.y) * aspect,
  )
  const byX = drag.rect.w + dx
  const byY = (drag.rect.h + dy) * aspect
  const width = clamp(Math.max(byX, byY), Math.min(MIN_SIZE, maxWidth), maxWidth)
  crop.w = width
  crop.h = width / aspect
}

function onPointerUp(event: PointerEvent): void {
  if (!drag) return
  const target = event.currentTarget as HTMLElement
  if (target.hasPointerCapture?.(event.pointerId)) target.releasePointerCapture(event.pointerId)
  drag = null
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (webp) => {
        if (webp) {
          resolve(webp)
          return
        }
        canvas.toBlob(
          (jpeg) => {
            if (jpeg) resolve(jpeg)
            else reject(new Error('图片导出失败，请换一张图片再试'))
          },
          'image/jpeg',
          0.9,
        )
      },
      'image/webp',
      0.92,
    )
  })
}

async function confirm(): Promise<void> {
  const img = imgEl.value
  if (!img || !loaded.value || busy.value) return

  busy.value = true
  error.value = null
  try {
    const scale = img.naturalWidth / imageRect.w
    const sourceX = (crop.x - imageRect.x) * scale
    const sourceY = (crop.y - imageRect.y) * scale
    const sourceW = crop.w * scale
    const sourceH = crop.h * scale

    const outWidth = Math.max(aspect * 90, Math.round(Math.min(maxOutputWidth, sourceW)))
    const outHeight = Math.round(outWidth / aspect)

    const canvas = document.createElement('canvas')
    canvas.width = outWidth
    canvas.height = outHeight
    const context = canvas.getContext('2d')
    if (!context) throw new Error('浏览器不支持 Canvas，无法裁剪图片')
    context.imageSmoothingQuality = 'high'
    context.drawImage(img, sourceX, sourceY, sourceW, sourceH, 0, 0, outWidth, outHeight)

    const blob = await toBlob(canvas)
    const type = blob.type || 'image/webp'
    const fallbackName =
      type === 'image/png' ? 'cover.png' : type === 'image/jpeg' ? 'cover.jpg' : 'cover.webp'
    emit('confirm', new File([blob], props.fileName || fallbackName, { type }))
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '裁剪失败'
  } finally {
    busy.value = false
  }
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') emit('cancel')
}

onMounted(() => {
  window.addEventListener('resize', onResize)
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize)
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div class="crop-dialog" role="dialog" aria-modal="true" aria-labelledby="crop-dialog-title">
    <div class="crop-dialog__panel">
      <h2 id="crop-dialog-title" class="panel__title">{{ heading }}</h2>
      <p class="panel__text">拖动选框移动位置，拖右下角手柄调整大小；框外内容会被裁掉。</p>

      <div ref="stageEl" class="crop-stage">
        <img
          ref="imgEl"
          class="crop-stage__img"
          :src="src"
          alt="待裁剪的图片"
          draggable="false"
          @load="onImageLoad"
        />
        <div
          v-if="loaded"
          class="crop-box"
          :style="boxStyle"
          @pointerdown="onPointerDown($event, 'move')"
          @pointermove="onPointerMove"
          @pointerup="onPointerUp"
          @pointercancel="onPointerUp"
        >
          <span
            class="crop-box__handle"
            aria-hidden="true"
            @pointerdown="onPointerDown($event, 'resize')"
            @pointermove="onPointerMove"
            @pointerup="onPointerUp"
            @pointercancel="onPointerUp"
          ></span>
        </div>
      </div>

      <p v-if="error" class="field__error" role="status">{{ error }}</p>

      <div class="action-row crop-dialog__actions">
        <button class="btn" type="button" :disabled="!loaded || busy" @click="confirm">
          <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M20 6 9 17l-5-5" />
          </svg>
          {{ busy ? '处理中…' : '使用裁剪后的图片' }}
        </button>
        <button class="btn btn--ghost" type="button" :disabled="busy" @click="emit('cancel')">
          取消
        </button>
      </div>
    </div>
  </div>
</template>
