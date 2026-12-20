<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

import type { ArchiveEntry } from '@/lib/archive'

const props = defineProps<{ entry: ArchiveEntry }>()

const year = computed(() => new Date(props.entry.event.rating_closes_at).getFullYear())

/** 举办期间：报名开始 → 评分截止 */
const range = computed(() => {
  const format = (value: string) =>
    new Date(value).toLocaleDateString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
  return `${format(props.entry.event.signup_opens_at)} – ${format(props.entry.event.rating_closes_at)}`
})
</script>

<template>
  <li class="panel archive">
    <p class="archive__title">
      <RouterLink :to="`/events/${entry.event.slug}`">{{ entry.event.title }}</RouterLink>
    </p>
    <p class="archive__meta">{{ year }} 年 · {{ range }}</p>
    <p class="archive__meta">共 {{ entry.workCount }} 件作品</p>

    <p v-if="entry.champion" class="archive__champion">
      <span class="badge">冠军</span>
      <RouterLink :to="`/works/${entry.champion.id}`">{{ entry.champion.title }}</RouterLink>
      <span class="archive__score">{{ entry.champion.avg_score.toFixed(2) }} 分</span>
    </p>
    <p v-else class="archive__meta">该届还没有评分</p>

    <div class="action-row">
      <RouterLink class="btn btn--ghost" :to="`/events/${entry.event.slug}/leaderboard`">
        看榜单
      </RouterLink>
      <RouterLink class="btn btn--ghost" :to="`/events/${entry.event.slug}`">回会场</RouterLink>
    </div>
  </li>
</template>
