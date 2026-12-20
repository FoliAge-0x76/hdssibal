<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import { listStorageAudits, type StorageAudit } from '@/lib/rdb'
import { useSessionStore } from '@/stores/session'

const session = useSessionStore()

const audits = ref<StorageAudit[]>([])
const loading = ref(true)
const loadError = ref<string | null>(null)

async function load(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    audits.value = await listStorageAudits()
  } catch (caught) {
    loadError.value = caught instanceof Error ? caught.message : '读取存储巡检记录失败'
  } finally {
    loading.value = false
  }
}

let loaded = false
watch(
  () => [session.isAdmin, session.initializing] as const,
  ([isAdmin, initializing]) => {
    if (initializing) return
    if (!isAdmin) {
      loading.value = false
      return
    }
    if (loaded) return
    loaded = true
    void load()
  },
  { immediate: true },
)

const latest = computed(() => audits.value[0] ?? null)

function formatBytes(value: number): string {
  if (value >= 1024 * 1024 * 1024) return `${(value / 1024 / 1024 / 1024).toFixed(2)} GB`
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(2)} MB`
  return `${(value / 1024).toFixed(0)} KB`
}

function formatTime(value: string): string {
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
  <p v-if="loadError" class="notice notice--error" role="status">{{ loadError }}</p>
  <p v-else-if="loading" class="notice" role="status">正在加载存储巡检记录…</p>

  <template v-else>
    <div class="action-row admin-export-actions">
      <button class="btn btn--ghost" type="button" @click="load">
        <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M21 12a9 9 0 1 1-2.6-6.4" />
          <path d="M21 3v6h-6" />
        </svg>
        刷新
      </button>
    </div>

    <p class="panel__text storage-audit__hint">
      云函数 <code class="admin-code">works-audit</code> 每周一 03:00 自动跑一次：把
      <code class="admin-code">works</code> 桶里的对象和 works 表引用的路径对账，无主对象超过 24
      小时才会被清理，结果写在这里。
    </p>

    <p v-if="!latest" class="panel panel--muted panel__text">
      还没有巡检记录。定时任务会在下个周一 03:00 跑第一次，也可以在控制台手动调用一次
      <code class="admin-code">works-audit</code>。
    </p>

    <template v-else>
      <p v-if="latest.over_threshold" class="notice notice--error" role="status">
        总占用 {{ formatBytes(latest.total_bytes) }} 已超过告警阈值（默认 10
        GB），请到云开发控制台的用量页确认资源点。
      </p>

      <section class="storage-audit__summary" aria-label="最近一次巡检">
        <div class="storage-audit__stat">
          <p class="storage-audit__label">对象数</p>
          <p class="storage-audit__value">{{ latest.object_count }}</p>
        </div>
        <div class="storage-audit__stat">
          <p class="storage-audit__label">总占用</p>
          <p class="storage-audit__value">{{ formatBytes(latest.total_bytes) }}</p>
        </div>
        <div class="storage-audit__stat">
          <p class="storage-audit__label">无主对象</p>
          <p class="storage-audit__value">{{ latest.orphan_count }}</p>
        </div>
        <div class="storage-audit__stat">
          <p class="storage-audit__label">缺失对象</p>
          <p class="storage-audit__value">{{ latest.missing_count }}</p>
        </div>
        <div class="storage-audit__stat">
          <p class="storage-audit__label">最近巡检</p>
          <p class="storage-audit__value storage-audit__value--time">
            {{ formatTime(latest.ran_at) }}
          </p>
        </div>
      </section>

      <p v-if="latest.detail?.missingPaths?.length" class="notice notice--error" role="status">
        表里引用了但桶里找不到：{{ latest.detail.missingPaths.join('、') }}
      </p>

      <section class="panel" aria-label="巡检历史">
        <h2 class="panel__title">巡检历史</h2>
        <div class="storage-audit__table-wrap">
          <table class="storage-audit__table">
            <thead>
              <tr>
                <th scope="col">时间</th>
                <th scope="col">对象</th>
                <th scope="col">总占用</th>
                <th scope="col">无主 / 已清理</th>
                <th scope="col">缺失</th>
                <th scope="col">告警</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="item in audits" :key="item.id">
                <td>{{ formatTime(item.ran_at) }}</td>
                <td>{{ item.object_count }}</td>
                <td>{{ formatBytes(item.total_bytes) }}</td>
                <td>{{ item.orphan_count }} / {{ item.orphan_deleted }}</td>
                <td>{{ item.missing_count }}</td>
                <td>{{ item.over_threshold ? '超阈值' : '—' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </template>
  </template>
</template>
