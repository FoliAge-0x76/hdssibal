import { createPinia } from 'pinia'
import { createApp } from 'vue'

import App from './App.vue'
import router from './router'
import { useSessionStore } from './stores/session'
import './styles/main.css'

const app = createApp(App)
const pinia = createPinia()

app.use(pinia)
app.use(router)

// 不 await：登录态在后台恢复，页面不必等它才能渲染
void useSessionStore(pinia).init()

app.mount('#app')
