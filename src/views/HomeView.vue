<script setup lang="ts">
const roadmap = [
  { state: '已就绪', text: '站点骨架、路由、深浅色主题与静态托管回退规则' },
  { state: '进行中', text: 'GitHub 登录接入与数据表结构' },
  { state: '待开工', text: '活动页、作品墙、投稿表单、评分与排行榜' },
]
</script>

<template>
  <section class="hero">
    <p class="hero__eyebrow">HD Ssibal Cup</p>
    <h1 class="hero__title">
      高清西八杯<br />
      <em>在线比赛会场</em>
    </h1>
    <p class="hero__lead">
      提交你的音游谱面作品，接受公众评分，实时查看排行榜。支持多届活动长期运营与往届归档。
    </p>
  </section>

  <section class="panel" aria-labelledby="status-title">
    <h2 id="status-title" class="panel__title">会场正在搭建中</h2>
    <p class="panel__text">
      活动列表、作品墙、投稿与评分功能将陆续开放，当前站点尚未开放登录与投稿。
    </p>
    <ul class="state-list">
      <li v-for="item in roadmap" :key="item.state">
        <span class="badge">{{ item.state }}</span>
        <span>{{ item.text }}</span>
      </li>
    </ul>
  </section>
</template>
