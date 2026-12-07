import { useState, type ReactNode } from 'react'
import { api, ApiError } from '../api/client'
import { usePlanStore } from '../store/plan'
import { Button, inputCls } from './ui'

export default function CodeGate({ children }: { children: ReactNode }) {
  const code = usePlanStore((s) => s.code)
  const setCode = usePlanStore((s) => s.setCode)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (code) return <>{children}</>

  const submit = async () => {
    setBusy(true)
    setError('')
    setCode(draft.trim())
    try {
      await api.checkCode()
    } catch (e) {
      setCode('')
      setError(e instanceof ApiError && e.status === 401 ? '访问码不正确，请向团契同工确认' : '无法连接服务器，请稍后再试')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="mx-auto flex min-h-full max-w-sm flex-col justify-center px-6">
      <h1 className="text-2xl font-semibold">团契接送</h1>
      <p className="mt-2 text-muted">请输入协调同工访问码</p>
      <form
        className="mt-6 space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <input className={inputCls} value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus aria-label="访问码" />
        {error && <p className="text-sm text-hard">{error}</p>}
        <Button kind="primary" className="w-full" disabled={!draft.trim() || busy} type="submit">
          进入
        </Button>
      </form>
    </main>
  )
}
