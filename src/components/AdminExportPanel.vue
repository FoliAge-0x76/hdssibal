<script setup lang="ts">
import { computed, ref, watch } from 'vue'

import {
  getEventLeaderboard,
  listAdminWorks,
  listAllEvents,
  type AdminWork,
  type EventRecord,
  type LeaderboardRow,
} from '@/lib/rdb'
import { useSessionStore } from '@/stores/session'

type ExportRow = {
  rank: number
  title: string
  author: string
  avg: number
  count: number
}

const session = useSessionStore()

const events = ref<EventRecord[]>([])
const eventId = ref('')
const rows = ref<ExportRow[]>([])
const loading = ref(true)
const loadingRows = ref(false)
const loadError = ref<string | null>(null)
const actionError = ref<string | null>(null)

const selectedEvent = computed(() => events.value.find((item) => item.id === eventId.value) ?? null)

async function loadEvents(): Promise<void> {
  loading.value = true
  loadError.value = null
  try {
    events.value = await listAllEvents()
    if (!eventId.value && events.value.length) {
      eventId.value = events.value[0].id
    }
  } catch (caught) {
    loadError.value = caught instanceof Error ? caught.message : '读取活动列表失败'
  } finally {
    loading.value = false
  }
}

async function loadRows(currentEventId: string): Promise<void> {
  if (!currentEventId) {
    rows.value = []
    return
  }

  loadingRows.value = true
  actionError.value = null
  try {
    const [leaderboard, works] = await Promise.all([
      getEventLeaderboard(currentEventId),
      listAdminWorks(currentEventId),
    ])
    const byId: Record<string, AdminWork> = {}
    for (const work of works) byId[work.id] = work
    rows.value = leaderboard.map((row: LeaderboardRow) => {
      const work = byId[row.work_id]
      return {
        rank: row.rank_no,
        title: work?.title ?? '（已删除作品）',
        author: work?.profiles?.display_name ?? work?.author_display ?? '—',
        avg: row.avg_score,
        count: row.rating_count,
      }
    })
  } catch (caught) {
    actionError.value = caught instanceof Error ? caught.message : '读取结果失败'
    rows.value = []
  } finally {
    loadingRows.value = false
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
    void loadEvents()
  },
  { immediate: true },
)

watch(eventId, (value) => {
  if (!session.isAdmin) return
  void loadRows(value)
})

function csvCell(value: string | number): string {
  const text = String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function downloadCsv(): void {
  const event = selectedEvent.value
  if (!event) return

  const header = ['名次', '作品标题', '作者', '平均分', '评分数']
  const lines = [header.join(',')]
  for (const row of rows.value) {
    lines.push(
      [
        row.rank,
        csvCell(row.title),
        csvCell(row.author),
        row.avg.toFixed(2),
        row.count,
      ].join(','),
    )
  }

  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${event.slug}-results.csv`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <p v-if="loadError" class="notice notice--error" role="status">{{ loadError }}</p>
  <p v-else-if="loading" class="notice" role="status">正在加载活动列表…</p>

  <template v-else>
    <p v-if="actionError" class="notice notice--error" role="status">{{ actionError }}</p>

    <div class="admin-toolbar">
      <label class="field admin-toolbar__field admin-toolbar__field--grow">
        <span class="field__label">选择活动</span>
        <select v-model="eventId" class="field__input">
          <option value="" disabled>请选择活动</option>
          <option v-for="item in events" :key="item.id" :value="item.id">{{ item.title }}</option>
        </select>
      </label>
    </div>

    <p v-if="loadingRows" class="notice" role="status">正在读取排行榜…</p>
    <p v-else-if="!rows.length" class="panel panel--muted panel__text">这届还没有可导出的评分结果。</p>

    <section v-else class="panel" aria-label="结果预览">
      <h2 class="panel__title">{{ selectedEvent?.title }} · 结果预览（{{ rows.length }}）</h2>
      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th scope="col">名次</th>
              <th scope="col">作品标题</th>
              <th scope="col">作者</th>
              <th scope="col">平均分</th>
              <th scope="col">评分数</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.rank">
              <td>{{ row.rank }}</td>
              <td>{{ row.title }}</td>
              <td>{{ row.author }}</td>
              <td>{{ row.avg.toFixed(2) }}</td>
              <td>{{ row.count }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <div class="action-row admin-export-actions">
      <button class="btn" type="button" :disabled="!rows.length" @click="downloadCsv">
        <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <path d="M7 10l5 5 5-5" />
          <path d="M12 15V3" />
        </svg>
        下载 CSV
      </button>
    </div>
  </template>
</template>
