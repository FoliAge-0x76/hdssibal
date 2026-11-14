<script setup lang="ts">
const sections = [
  {
    title: '原创与授权',
    body: '投稿作品须为你本人创作，或已取得原作者的明确授权。引用他人素材时，请在作品简介中注明来源。',
  },
  {
    title: '禁止事项',
    body: '禁止提交抄袭、盗用他人成果，或含有恶意、侵权内容的文件。违规作品将被直接下架，相关文件一并删除。',
  },
  {
    title: '投稿格式',
    body: '每件作品必须包含三个固定文件：track.mp3（音频）、maidata.txt（谱面文本）、bg.png 或 bg.jpg（背景图，二选一）。文件名必须完全一致，可直接解压使用；三件合计不得超过 10 MB。',
  },
  {
    title: '文件托管与授权',
    body: '三件套由本站统一存储并提供下载。上传即表示你授权本站存储、展示这些文件；作品删除或下架时，对应文件会被一并删除。',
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
        <li>三件套的打包/导出说明与常见问题（音频码率、图片压缩建议）</li>
        <li>隐私声明全文与侵权投诉邮箱、下架处理时限</li>
      </ul>
    </section>
  </article>
</template>
