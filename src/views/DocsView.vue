<script setup lang="ts">
import { RouterLink } from 'vue-router'
</script>

<template>
  <article class="article">
    <header class="article__header">
      <p class="hero__eyebrow">Docs</p>
      <h1 class="article__title">文档</h1>
      <p class="hero__lead">平台文档正在整理中，上线后会放到这里。</p>
    </header>

    <section class="panel panel--muted">
      <h2 class="panel__title">暂时可以先看</h2>
      <ul class="state-list">
        <li>
          <RouterLink to="/about">投稿须知</RouterLink>：投稿格式、评分规则与免责条款
        </li>
      </ul>
    </section>
  </article>
</template>
