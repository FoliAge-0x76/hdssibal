import { copyFile } from 'node:fs/promises'
import { fileURLToPath, URL } from 'node:url'

import vue from '@vitejs/plugin-vue'
import { defineConfig, type Plugin } from 'vite'

/**
 * GitHub Pages 没有「重写 / 回退」能力：把首页复制成 404.html，
 * 这样直接访问或刷新 /hdssibal/events/2026-test 时仍由前端路由接管（HTTP 状态码是 404，页面正常）。
 */
function spaFallback404(): Plugin {
  return {
    name: 'spa-fallback-404',
    apply: 'build',
    async closeBundle() {
      const outDir = fileURLToPath(new URL('./dist', import.meta.url))
      await copyFile(`${outDir}/index.html`, `${outDir}/404.html`).catch(() => undefined)
    },
  }
}

export default defineConfig(({ mode }) => ({
  // GitHub Pages 项目页在子路径 /hdssibal/ 下；本地开发用根路径。
  // 部署脚本或切换到自有域名时可用 VITE_BASE 覆盖（例如 VITE_BASE=/）。
  base: process.env.VITE_BASE ?? (mode === 'production' ? '/hdssibal/' : '/'),

  plugins: [vue(), spaFallback404()],

  resolve: {
    alias: {
      // 与 tsconfig.json 的 paths 保持一致，改一处必须同步另一处
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },

  server: {
    // strictPort：端口被占用时直接报错，而不是悄悄换端口。
    // 这样能避免「换了端口 → 忘记更新 CloudBase 安全来源 / GitHub 回调 → 登录失败」的坑。
    port: 5173,
    strictPort: true,
  },

  build: {
    outDir: 'dist',
    sourcemap: false,
  },
}))
