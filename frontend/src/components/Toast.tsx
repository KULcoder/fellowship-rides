import { useEffect } from 'react'
import { useUi } from '../store/ui'

export default function Toast() {
  const { message, tone, clear } = useUi()
  useEffect(() => {
    if (!message) return
    const t = setTimeout(clear, 4000)
    return () => clearTimeout(t)
  }, [message, clear])
  if (!message) return null
  return (
    <div role="status" className="fixed inset-x-4 bottom-20 z-50 mx-auto max-w-md" onClick={clear}>
      <div className={`rounded-lg px-4 py-3 text-sm shadow-lg ${tone === 'error' ? 'bg-hard text-white' : 'bg-ink text-white'}`}>
        {message}
      </div>
    </div>
  )
}
