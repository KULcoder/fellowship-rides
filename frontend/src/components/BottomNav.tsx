import { NavLink } from 'react-router-dom'

const TABS = [
  { to: '/', label: '活动' },
  { to: '/roster', label: '名单' },
  { to: '/plan', label: '方案' },
  { to: '/export', label: '导出' },
]

export default function BottomNav() {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card pb-[env(safe-area-inset-bottom)]">
      <ul className="mx-auto flex max-w-xl">
        {TABS.map((t) => (
          <li key={t.to} className="flex-1">
            <NavLink
              to={t.to}
              end
              className={({ isActive }) =>
                `block py-3 text-center text-[15px] ${isActive ? 'font-semibold text-ink' : 'text-muted'}`
              }
            >
              {({ isActive }) => (
                <span className={`inline-block border-b-[3px] pb-0.5 ${isActive ? 'border-road' : 'border-transparent'}`}>
                  {t.label}
                </span>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
