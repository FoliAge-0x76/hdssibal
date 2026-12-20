<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'

import { useTheme } from '@/composables/useTheme'
import { useSessionStore } from '@/stores/session'

const { theme, toggleTheme } = useTheme()
const session = useSessionStore()

const year = new Date().getFullYear()
</script>

<template>
  <div class="app-shell">
    <header class="site-header">
      <div class="wrap site-header__inner">
        <RouterLink class="brand" to="/">
          <span class="brand__mark" aria-hidden="true">HD</span>
          <span class="brand__name">高清西八杯</span>
        </RouterLink>

        <nav class="site-nav" aria-label="主导航">
          <RouterLink to="/">主页</RouterLink>
          <RouterLink to="/events">活动</RouterLink>
          <RouterLink v-if="session.user" to="/me/ratings">我的评分</RouterLink>
          <RouterLink to="/about">投稿须知</RouterLink>
        </nav>

        <div class="account">
          <template v-if="session.user">
            <img
              v-if="session.avatarUrl"
              class="account__avatar"
              :src="session.avatarUrl"
              alt=""
              width="28"
              height="28"
            />
            <span class="account__name">{{ session.displayName }}</span>
            <button
              class="account__button"
              type="button"
              :disabled="session.pending"
              @click="session.signOut()"
            >
              退出
            </button>
          </template>
          <button
            v-else
            class="account__button account__button--primary"
            type="button"
            :disabled="!session.configured || session.initializing || session.pending"
            :title="session.configured ? '' : '后端尚未配置'"
            @click="session.signInWithGitHub()"
          >
            {{ session.initializing ? '检查登录…' : '使用 GitHub 登录' }}
          </button>
        </div>

        <button
          class="theme-toggle"
          type="button"
          :aria-label="theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'"
          @click="toggleTheme"
        >
          {{ theme === 'dark' ? '浅色' : '深色' }}
        </button>
      </div>
    </header>

    <main class="site-main">
      <div class="wrap">
        <p v-if="session.error" class="notice notice--error" role="status">
          {{ session.error }}
        </p>
        <RouterView />
      </div>
    </main>

    <footer class="site-footer">
      <div class="wrap site-footer__inner">
        <p class="site-footer__copyright">
          © {{ year }} 高清西八杯 HD Ssibal Cup
        </p>

        <nav class="site-footer__links" aria-label="页脚导航">
          <RouterLink to="/about">投稿须知</RouterLink>
          <span class="site-footer__todo">隐私声明（待定稿）</span>
          <span class="site-footer__todo">侵权投诉渠道（待配置）</span>
        </nav>
      </div>
      <div class="wrap">
        <p class="site-footer__disclaimer">
          本平台代存投稿三件套（track.mp3 / maidata.txt / bg.*）并提供站内下载；作品版权责任由投稿者承担，侵权内容可投诉下架。
        </p>
      </div>
    </footer>
  </div>
</template>
