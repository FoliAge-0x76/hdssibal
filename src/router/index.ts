import { createRouter, createWebHistory } from 'vue-router'

/**
 * 路由表。
 *
 * 当前只保留 M0/M2 阶段能跑通的页面；作品详情、投稿、后台等路由
 * 待对应里程碑实现后再补，避免留下点进去就 404 的死链接。
 *
 * 需要登录的路由后续在此处补 meta.requiresAuth 与全局守卫。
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
    },
    {
      path: '/events/new',
      name: 'event-new',
      component: () => import('@/views/EventApplyView.vue'),
    },
    {
      path: '/events/:slug',
      name: 'event',
      component: () => import('@/views/EventView.vue'),
    },
    {
      path: '/events/:slug/edit',
      name: 'event-edit',
      component: () => import('@/views/EventApplyView.vue'),
    },
    {
      path: '/events/:slug/submit',
      name: 'work-submit',
      component: () => import('@/views/SubmitWorkView.vue'),
    },
    {
      path: '/events/:slug/leaderboard',
      name: 'event-leaderboard',
      component: () => import('@/views/LeaderboardView.vue'),
    },
    {
      path: '/events/:slug/registrants',
      name: 'event-registrants',
      component: () => import('@/views/RegistrantsView.vue'),
    },
    {
      path: '/works/:id',
      name: 'work',
      component: () => import('@/views/WorkView.vue'),
    },
    {
      path: '/works/:id/edit',
      name: 'work-edit',
      component: () => import('@/views/EditWorkView.vue'),
    },
    {
      path: '/me',
      name: 'me',
      component: () => import('@/views/MeView.vue'),
    },
    {
      path: '/me/edit',
      name: 'me-edit',
      component: () => import('@/views/ProfileEditView.vue'),
    },
    {
      path: '/me/ratings',
      name: 'my-ratings',
      component: () => import('@/views/MyRatingsView.vue'),
    },
    {
      path: '/admin',
      name: 'admin',
      component: () => import('@/views/AdminConsoleView.vue'),
    },
    {
      path: '/admin/reviews',
      name: 'admin-reviews',
      component: () => import('@/views/AdminReviewsView.vue'),
    },
    {
      path: '/about',
      name: 'about',
      component: () => import('@/views/AboutView.vue'),
    },
    {
      path: '/docs',
      name: 'docs',
      component: () => import('@/views/DocsView.vue'),
    },
    {
      path: '/archive',
      name: 'archive',
      component: () => import('@/views/ArchiveView.vue'),
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('@/views/NotFoundView.vue'),
    },
  ],
  scrollBehavior: () => ({ top: 0 }),
})

export default router
