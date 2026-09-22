import { fileURLToPath, URL } from 'node:url'

import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [vue()],

  resolve: {
    alias: {
      // 与 tsconfig.json 的 paths 保持一致，改一处必须同步另一处
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },

  server: {
    // strictPort：端口被占用时直接报错，而不是悄悄换端口。
    // 这样能避免「换了端口 → 忘记更新 Supabase 重定向白名单 → 登录失败」的坑。
    port: 5173,
    strictPort: true,
  },

  build: {
    outDir: 'dist',
    sourcemap: false,
  },
})
