import { useEffect, useState } from 'react'

/** Thanh vàng dính trên cùng khi mất mạng (theo navigator.onLine). */
export default function OfflineBar() {
  const [online, setOnline] = useState(() => navigator.onLine)

  useEffect(() => {
    const up = () => setOnline(true)
    const down = () => setOnline(false)
    window.addEventListener('online', up)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', up)
      window.removeEventListener('offline', down)
    }
  }, [])

  if (online) return null
  return (
    <div className="ui-offline no-print" role="status">
      Mất kết nối. Đang thử lại…
    </div>
  )
}
