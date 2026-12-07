import { EVENT_LABEL } from '../lib/time'
import { resolveConflict, useDraftSync } from '../lib/sync'
import { useUi } from '../store/ui'
import { Button, Sheet } from './ui'

/** Turns on draft sync for the coordinator screens and asks what to do on a conflict. */
export function SyncRunner() {
  useDraftSync(true)
  const conflict = useUi((s) => s.conflict)
  if (!conflict) return null
  return (
    <Sheet title="其他同工刚更新了方案" onClose={() => {}}>
      <p className="text-[15px]">
        {EVENT_LABEL[conflict.kind]}在服务器上有更新的版本，而这台设备上也有还没保存的修改。要用哪一份？
      </p>
      <div className="mt-4 space-y-2">
        <Button kind="primary" className="w-full" onClick={() => resolveConflict('theirs')}>
          载入最新版本（放弃这台设备的修改）
        </Button>
        <Button className="w-full" onClick={() => resolveConflict('mine')}>
          用这台设备的版本覆盖
        </Button>
      </div>
    </Sheet>
  )
}

const LABEL = { idle: '', saving: '保存中…', saved: '已同步', offline: '未连接服务器，修改先存在本机', conflict: '有冲突待处理' }

export function SyncStatus() {
  const sync = useUi((s) => s.sync)
  if (!LABEL[sync]) return null
  return <p className={`mx-auto mt-1 max-w-xl text-right text-[11px] ${sync === 'offline' || sync === 'conflict' ? 'text-hard' : 'text-muted'}`}>{LABEL[sync]}</p>
}
