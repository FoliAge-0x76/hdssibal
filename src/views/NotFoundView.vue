<script setup lang="ts">
import { RouterLink } from 'vue-router'
</script>

<template>
  <section class="panel panel--center">
    <p class="not-found__code">404</p>
    <h1 class="panel__title">这个页面不存在</h1>
    <p class="panel__text">
      链接可能已失效，或者地址输错了。回到主页看看正在进行的活动吧。
    </p>
    <RouterLink class="btn" to="/">返回主页</RouterLink>
  </section>
</template>
