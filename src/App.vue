<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'

import { useTheme } from '@/composables/useTheme'
import { useSessionStore } from '@/stores/session'

const { theme, toggleTheme } = useTheme()
const session = useSessionStore()
const route = useRoute()

const year = new Date().getFullYear()

const menuOpen = ref(false)
const accountRef = ref<HTMLElement | null>(null)

function closeMenu(): void {
  menuOpen.value = false
}

function signOut(): void {
  closeMenu()
  void session.signOut()
}

function onDocumentPointerDown(event: Event): void {
  if (!menuOpen.value) return
  if (accountRef.value?.contains(event.target as Node)) return
  closeMenu()
}

function onDocumentKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape') closeMenu()
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown)
  document.addEventListener('keydown', onDocumentKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  document.removeEventListener('keydown', onDocumentKeydown)
})

watch(() => route.fullPath, closeMenu)
watch(() => session.user, closeMenu)
</script>

<template>
  <div class="app-shell">
    <header class="site-header">
      <div class="wrap site-header__inner">
        <RouterLink class="brand" to="/">
          <svg class="brand__mark" viewBox="0 0 64 64" role="img" aria-label="高清西八杯">
            <defs>
              <linearGradient id="brand-grad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" style="stop-color: var(--accent)" />
                <stop offset="1" style="stop-color: var(--accent-alt)" />
              </linearGradient>
              <mask id="brand-rabbit" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
                <g fill="#fff">
                  <ellipse cx="21" cy="16" rx="6.5" ry="14" transform="rotate(-10 21 16)" />
                  <ellipse cx="43" cy="16" rx="6.5" ry="14" transform="rotate(10 43 16)" />
                  <circle cx="32" cy="42" r="17" />
                </g>
                <g fill="#000">
                  <circle cx="25.5" cy="40" r="2.6" />
                  <circle cx="38.5" cy="40" r="2.6" />
                </g>
              </mask>
            </defs>
            <rect width="64" height="64" fill="url(#brand-grad)" mask="url(#brand-rabbit)" />
          </svg>
          <span class="brand__name">高清西八杯</span>
        </RouterLink>

        <nav class="site-nav" aria-label="主导航">
          <RouterLink to="/events">活动</RouterLink>
          <RouterLink to="/docs">文档</RouterLink>
        </nav>

        <div ref="accountRef" class="account">
          <template v-if="session.user">
            <button
              class="account__trigger"
              type="button"
              aria-haspopup="menu"
              :aria-expanded="menuOpen"
              @click="menuOpen = !menuOpen"
            >
              <img
                v-if="session.avatarUrl"
                class="account__avatar"
                :src="session.avatarUrl"
                alt=""
                width="28"
                height="28"
              />
              <span v-else class="account__avatar account__avatar--empty" aria-hidden="true"></span>
              <span class="account__name">{{ session.displayName }}</span>
              <svg class="account__caret" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 9l6 6 6-6" />
              </svg>
            </button>

            <div v-if="menuOpen" class="account__menu" role="menu">
              <RouterLink class="account__item" role="menuitem" to="/me" @click="closeMenu">
                <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M3 10.5 12 3l9 7.5" />
                  <path d="M5 9.5V21h14V9.5" />
                </svg>
                我的主页
              </RouterLink>
              <RouterLink
                v-if="session.isAdmin"
                class="account__item"
                role="menuitem"
                to="/admin"
                @click="closeMenu"
              >
                <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3" />
                  <path d="M2 14h4M10 8h4M18 16h4" />
                </svg>
                控制台
              </RouterLink>
              <button
                class="account__item account__item--danger"
                type="button"
                role="menuitem"
                :disabled="session.pending"
                @click="signOut"
              >
                <svg class="btn__icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <path d="M16 17l5-5-5-5" />
                  <path d="M21 12H9" />
                </svg>
                登出
              </button>
            </div>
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
          :title="theme === 'dark' ? '切换到浅色主题' : '切换到深色主题'"
          @click="toggleTheme"
        >
          <svg v-if="theme === 'dark'" class="theme-toggle__icon" viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </svg>
          <svg v-else class="theme-toggle__icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
          </svg>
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
          <RouterLink to="/about">关于我们</RouterLink>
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
