<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId } from 'vue'

/**
 * 通用确认弹窗：删除 / 撤销这类不可逆操作前拦一道，避免误触。
 * 默认焦点落在「取消」上，Esc 与点遮罩都等同于取消。
 */
const props = withDefaults(
  defineProps<{
    title: string
    message?: string
    confirmLabel?: string
    cancelLabel?: string
    /** 危险操作：确认按钮用红色 */
    danger?: boolean
    busy?: boolean
  }>(),
  {
    message: '',
    confirmLabel: '确定',
    cancelLabel: '取消',
    danger: false,
    busy: false,
  },
)

const emit = defineEmits<{ confirm: []; cancel: [] }>()

const uid = useId()
const titleId = `${uid}-confirm-title`
const messageId = `${uid}-confirm-message`
const cancelEl = ref<HTMLButtonElement | null>(null)

function onKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') emit('cancel')
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  cancelEl.value?.focus()
})

onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <div
    class="confirm-dialog"
    role="alertdialog"
    aria-modal="true"
    :aria-labelledby="titleId"
    :aria-describedby="props.message ? messageId : undefined"
    @click.self="emit('cancel')"
  >
    <div class="confirm-dialog__panel">
      <h2 :id="titleId" class="panel__title">{{ props.title }}</h2>
      <p v-if="props.message" :id="messageId" class="panel__text">{{ props.message }}</p>

      <div class="action-row confirm-dialog__actions">
        <button
          class="btn"
          :class="{ 'btn--red': props.danger }"
          type="button"
          :disabled="props.busy"
          @click="emit('confirm')"
        >
          <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
            <path v-if="props.danger" d="M3 6h18" />
            <path v-if="props.danger" d="M8 6V4h8v2" />
            <path v-if="props.danger" d="M19 6l-1 14H6L5 6" />
            <path v-if="props.danger" d="M10 11v6M14 11v6" />
            <path v-else d="M20 6 9 17l-5-5" />
          </svg>
          {{ props.busy ? '处理中…' : props.confirmLabel }}
        </button>
        <button
          ref="cancelEl"
          class="btn btn--ghost"
          type="button"
          :disabled="props.busy"
          @click="emit('cancel')"
        >
          {{ props.cancelLabel }}
        </button>
      </div>
    </div>
  </div>
</template>
