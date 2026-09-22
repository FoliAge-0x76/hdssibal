<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'

import { useTheme } from '@/composables/useTheme'

const { theme, toggleTheme } = useTheme()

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
          <RouterLink to="/about">投稿须知</RouterLink>
        </nav>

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
          本平台仅提供投稿与作品展示，不代存谱面与音频文件，作品的版权责任由投稿者承担。
        </p>
      </div>
    </footer>
  </div>
</template>
