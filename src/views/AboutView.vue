<script setup lang="ts">
const sections = [
  {
    title: '原创与授权',
    body: '投稿作品须为你本人创作，或已取得原作者的明确授权。引用他人素材时，请在作品简介中注明来源。',
  },
  {
    title: '禁止事项',
    body: '禁止提交抄袭、盗用他人成果，或指向恶意、侵权内容的外链。违规作品将被直接下架。',
  },
  {
    title: '谱面托管',
    body: '平台不代存谱面与音频文件，仅保存并展示你提供的公开下载外链。请自备长期稳定的托管地址，以免活动期间链接失效。',
  },
  {
    title: '评分规则',
    body: '所有登录用户均可为作品打 1–5 星，同一作品可随时修改自己的评分；评分截止后统一锁定，不再接受增删改。',
  },
  {
    title: '平台免责',
    body: '平台仅提供投稿与展示功能，作品的版权与合规责任由投稿者承担。',
  },
]
</script>

<template>
  <article class="article">
    <header class="article__header">
      <p class="hero__eyebrow">Submission Guide</p>
      <h1 class="article__title">投稿须知</h1>
      <p class="hero__lead">
        投稿前请先读完本页。提交作品即表示你已阅读并同意下列条款。
      </p>
    </header>

    <section v-for="item in sections" :key="item.title" class="panel">
      <h2 class="panel__title">{{ item.title }}</h2>
      <p class="panel__text">{{ item.body }}</p>
    </section>

    <section class="panel panel--muted">
      <h2 class="panel__title">待补充内容</h2>
      <ul class="state-list">
        <li>已放行的谱面托管平台清单与推荐托管教程</li>
        <li>「申请添加托管平台」的联络方式</li>
        <li>隐私声明全文与侵权投诉邮箱</li>
      </ul>
    </section>
  </article>
</template>
