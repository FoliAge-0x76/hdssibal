<script setup lang="ts">
import { onMounted, ref } from 'vue'

import ArchiveCard from '@/components/ArchiveCard.vue'
import { useNowClock } from '@/composables/useNowClock'
import { buildArchiveEntries, pickEndedEvents, type ArchiveEntry } from '@/lib/archive'
import { cloudbaseConfigError, isCloudBaseConfigured } from '@/lib/cloudbase'
import { listEvents } from '@/lib/rdb'

const { now } = useNowClock()

const entries = ref<ArchiveEntry[]>([])
const loading = ref(true)
const error = ref<string | null>(cloudbaseConfigError?.message ?? null)

onMounted(async () => {
  if (!isCloudBaseConfigured()) {
    loading.value = false
    return
  }

  try {
    const events = await listEvents()
    entries.value = await buildArchiveEntries(pickEndedEvents(events, now.value))
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '读取往届归档失败'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <section class="hero">
    <p class="hero__eyebrow">Archive</p>
    <h1 class="hero__title">往届归档</h1>
    <p class="hero__lead">历届已结束的活动都留在这里：作品墙与排行榜保持锁定，随时可以翻查。</p>
  </section>

  <p v-if="error" class="notice notice--error" role="status">{{ error }}</p>
  <p v-else-if="loading" class="notice" role="status">正在加载往届归档…</p>

  <template v-else>
    <section v-if="entries.length" aria-labelledby="archive-title">
      <h2 id="archive-title" class="section-title">已结束的 {{ entries.length }} 届</h2>
      <ol class="archive-grid">
        <ArchiveCard v-for="item in entries" :key="item.event.id" :entry="item" />
      </ol>
    </section>

    <p v-else class="panel panel--muted panel__text">
      还没有结束的活动。第一届评分截止后会出现在这里。
    </p>
  </template>
</template>
