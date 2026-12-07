import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { usePlanStore } from '../store/plan'
import EventBar from './EventBar'

// Lets React's act() work outside a test-library setup.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('EventBar', () => {
  it('renders both activities and switches on click', async () => {
    usePlanStore.getState().reset()
    const el = document.createElement('div')
    const errors: unknown[] = []
    const orig = console.error
    console.error = (...a: unknown[]) => {
      if (!String(a[0]).includes('not wrapped in act')) errors.push(a) // async persist hydration, test-only
    }
    const root = createRoot(el)
    await act(async () => root.render(<EventBar />))
    expect(el.textContent).toContain('周六查经')
    expect(el.textContent).toContain('周日主日')
    const sunday = [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('周日主日'))!
    await act(async () => sunday.click())
    expect(usePlanStore.getState().active).toBe('sunday_service')
    expect(sunday.getAttribute('aria-selected')).toBe('true')
    root.unmount()
    console.error = orig
    expect(errors).toEqual([])
  })
})
