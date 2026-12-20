<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'

import { cloudbaseConfigError, isCloudBaseConfigured } from '@/lib/cloudbase'
import { getEventBySlug, listRegistrants, type EventRecord, type Registrant } from '@/lib/rdb'
import { useSessionStore } from '@/stores/session'

const route = useRoute()
const session = useSessionStore()

const event = ref<EventRecord | null>(null)
const registrants = ref<Registrant[]>([])
const loading = ref(true)
const notFound = ref(false)
const error = ref<string | null>(cloudbaseConfigError?.message ?? null)

const slug = computed(() => String(route.params.slug ?? ''))

async function load(currentSlug: string): Promise<void> {
  if (!currentSlug) return

  loading.value = true
  notFound.value = false
  error.value = null

  if (!isCloudBaseConfigured()) {
    loading.value = false
    return
  }

  try {
    const found = await getEventBySlug(currentSlug)
    if (!found) {
      notFound.value = true
      event.value = null
      registrants.value = []
      return
    }
    event.value = found
    registrants.value = await listRegistrants(found.id)
  } catch (caught) {
    error.value = caught instanceof Error ? caught.message : '读取报名名单失败'
  } finally {
    loading.value = false
  }
}

onMounted(() => void load(slug.value))
watch(slug, (value) => void load(value))

function formatDate(value: string): string {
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
  <p v-if="error" class="notice notice--error" role="status">{{ error }}</p>
  <p v-else-if="loading" class="notice" role="status">正在加载报名名单…</p>

  <section v-else-if="notFound" class="panel panel--center">
    <h1 class="panel__title">找不到这届活动</h1>
    <RouterLink class="btn" to="/events">返回活动列表</RouterLink>
  </section>

  <template v-else-if="event">
    <section class="hero">
      <p class="hero__eyebrow">Registrants</p>
      <h1 class="hero__title">{{ event.title }} · 报名名单</h1>
      <div class="action-row">
        <RouterLink class="btn btn--ghost" :to="`/events/${event.slug}`">返回会场</RouterLink>
      </div>
    </section>

    <section class="panel" aria-labelledby="registrants-title">
      <h2 id="registrants-title" class="panel__title">已报名（{{ registrants.length }}）</h2>

      <ul v-if="registrants.length" class="registrant-list registrant-list--detail">
        <li v-for="item in registrants" :key="item.user_id" class="registrant">
          <img
            v-if="item.profiles?.avatar_url"
            class="registrant__avatar"
            :src="item.profiles.avatar_url"
            alt=""
            loading="lazy"
          />
          <span
            v-else
            class="registrant__avatar registrant__avatar--empty"
            aria-hidden="true"
          ></span>
          <span class="registrant__name">
            {{ item.profiles?.display_name ?? item.profiles?.github_login ?? '匿名选手' }}
          </span>
          <span v-if="session.isAdmin && item.profiles?.github_login" class="registrant__time">
            @{{ item.profiles.github_login }}
          </span>
          <span class="registrant__time">{{ formatDate(item.created_at) }}</span>
        </li>
      </ul>

      <p v-else class="panel__text">还没有人报名。</p>
    </section>
  </template>
</template>
