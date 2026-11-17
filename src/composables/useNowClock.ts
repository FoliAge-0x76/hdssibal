import { onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * 每秒走一次的时钟，只用于倒计时显示。
 * 页面隐藏时暂停，避免后台标签页白跑。
 */
export function useNowClock() {
  const now = ref(Date.now())
  let timer: number | null = null

  function stop(): void {
    if (timer !== null) {
      window.clearInterval(timer)
      timer = null
    }
  }

  function start(): void {
    stop()
    now.value = Date.now()
    timer = window.setInterval(() => {
      now.value = Date.now()
    }, 1000)
  }

  function onVisibilityChange(): void {
    if (document.visibilityState === 'visible') start()
    else stop()
  }

  onMounted(() => {
    start()
    document.addEventListener('visibilitychange', onVisibilityChange)
  })

  onBeforeUnmount(() => {
    stop()
    document.removeEventListener('visibilitychange', onVisibilityChange)
  })

  return { now }
}
