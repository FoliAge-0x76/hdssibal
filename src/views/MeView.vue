<script setup lang="ts">
import { RouterLink } from 'vue-router'

import { useSessionStore } from '@/stores/session'

const session = useSessionStore()
</script>

<template>
  <article class="article">
    <header class="article__header">
      <p class="hero__eyebrow">Me</p>
      <h1 class="article__title">我的主页</h1>
      <p v-if="session.user" class="hero__lead">{{ session.displayName }} 的个人主页</p>
    </header>

    <section v-if="!session.user" class="panel panel--center">
      <h2 class="panel__title">登录后查看我的主页</h2>
      <p class="panel__text">我的作品、我的评分等信息会集中在这里。</p>
      <button
        class="btn"
        type="button"
        :disabled="!session.configured || session.initializing || session.pending"
        @click="session.signInWithGitHub()"
      >
        {{ session.initializing ? '检查登录…' : '使用 GitHub 登录' }}
      </button>
    </section>

    <section v-else class="panel">
      <h2 class="panel__title">建设中</h2>
      <p class="panel__text">
        我的主页还在整理，目前可以先看 <RouterLink to="/me/ratings">我的评分</RouterLink>。
      </p>
    </section>
  </article>
</template>
