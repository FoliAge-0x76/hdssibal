import { createRouter, createWebHistory } from 'vue-router'

import { setPageMeta } from '@/lib/seo'

/**
 * 路由表。
 *
 * meta.title 是给搜索 / 社交卡片用的页面标题（不含站点名，见 lib/seo）：
 * 静态页面写在这里；活动页与作品页拿不到真实标题，由视图加载完再覆盖。
 */
const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('@/views/HomeView.vue'),
    },
    {
      path: '/events',
      name: 'events',
      component: () => import('@/views/EventsView.vue'),
      meta: { title: '活动列表' },
    },
    {
      path: '/events/new',
      name: 'event-new',
      component: () => import('@/views/EventApplyView.vue'),
      meta: { title: '申请创建活动' },
    },
    {
      path: '/events/:slug',
      name: 'event',
      component: () => import('@/views/EventView.vue'),
      meta: { title: '活动会场' },
    },
    {
      path: '/events/:slug/edit',
      name: 'event-edit',
      component: () => import('@/views/EventApplyView.vue'),
      meta: { title: '修改活动' },
    },
    {
      path: '/events/:slug/submit',
      name: 'work-submit',
      component: () => import('@/views/SubmitWorkView.vue'),
      meta: { title: '投稿' },
    },
    {
      path: '/events/:slug/leaderboard',
      name: 'event-leaderboard',
      component: () => import('@/views/LeaderboardView.vue'),
      meta: { title: '排行榜' },
    },
    {
      path: '/events/:slug/registrants',
      name: 'event-registrants',
      component: () => import('@/views/RegistrantsView.vue'),
      meta: { title: '已报名选手' },
    },
    {
      path: '/works/:id',
      name: 'work',
      component: () => import('@/views/WorkView.vue'),
      meta: { title: '作品详情' },
    },
    {
      path: '/works/:id/edit',
      name: 'work-edit',
      component: () => import('@/views/EditWorkView.vue'),
      meta: { title: '编辑作品' },
    },
    {
      path: '/me',
      name: 'me',
      component: () => import('@/views/MeView.vue'),
      meta: { title: '我的主页' },
    },
    {
      path: '/me/edit',
      name: 'me-edit',
      component: () => import('@/views/ProfileEditView.vue'),
      meta: { title: '编辑个人资料' },
    },
    {
      path: '/me/ratings',
      name: 'my-ratings',
      component: () => import('@/views/MyRatingsView.vue'),
      meta: { title: '我的评分' },
    },
    {
      path: '/admin',
      name: 'admin',
      component: () => import('@/views/AdminConsoleView.vue'),
      meta: { title: '控制台' },
    },
    {
      path: '/admin/reviews',
      name: 'admin-reviews',
      component: () => import('@/views/AdminReviewsView.vue'),
      meta: { title: '活动审核' },
    },
    {
      path: '/about',
      name: 'about',
      component: () => import('@/views/AboutView.vue'),
      meta: { title: '关于我们' },
    },
    {
      path: '/docs',
      name: 'docs',
      component: () => import('@/views/DocsView.vue'),
      meta: { title: '文档' },
    },
    {
      path: '/archive',
      name: 'archive',
      component: () => import('@/views/ArchiveView.vue'),
      meta: { title: '往届归档' },
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/views/NotFoundView.vue'),
      meta: { title: '页面不存在' },
    },
  ],
  scrollBehavior: () => ({ top: 0 }),
})

router.afterEach((to) => {
  const title = typeof to.meta.title === 'string' ? to.meta.title : null
  if (!title) {
    // 主页用站点默认标题（由 setPageMeta 填空）
    setPageMeta({ path: to.fullPath })
    return
  }
  setPageMeta({ title, path: to.fullPath })
})

export default router
