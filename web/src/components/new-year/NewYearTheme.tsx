/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { cn } from '@/lib/utils'

import { endsAt, isNewYear, StageContext, startsAt } from './new-year'

export function NewYearTheme({
  children,
  pathname,
}: {
  children: ReactNode
  pathname: string
}) {
  const [active, setActive] = useState(() => isNewYear(Date.now()))
  const [stage, setStage] = useState<HTMLElement | null>(null)

  useEffect(() => {
    if (Date.now() >= endsAt) return
    let timer: number
    const refresh = () => {
      clearTimeout(timer)
      const now = Date.now()
      setActive(isNewYear(now))
      if (now < endsAt) {
        const next = now < startsAt ? startsAt : endsAt
        timer = window.setTimeout(refresh, Math.min(next - now, 2_147_483_647))
      }
    }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('pageshow', refresh)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('pageshow', refresh)
    }
  }, [])

  const show = active && (
    <Fireworks
      key={pathname}
      inConsole={stage?.dataset.slot === 'sidebar-inset'}
    />
  )
  return (
    <StageContext.Provider value={active ? setStage : null}>
      {children}
      {stage ? createPortal(show, stage) : show}
    </StageContext.Provider>
  )
}

function Fireworks({ inConsole }: { inConsole: boolean }) {
  const [finished, setFinished] = useState(
    () =>
      typeof window === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (finished || !canvas.current) return
    const element = canvas.current
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const finish = () => setFinished(true)
    let cleanup: (() => void) | undefined
    let disposed = false
    const start = () => {
      if (document.hidden || motion.matches) return
      document.removeEventListener('visibilitychange', start)
      document.addEventListener('visibilitychange', finish, { once: true })
      // A decorative chunk must never block the page if it fails to load.
      void import('./fireworks')
        .then(({ playFireworks }) => {
          if (!disposed) cleanup = playFireworks(element, finish)
        })
        .catch(finish)
    }
    if (document.hidden) document.addEventListener('visibilitychange', start)
    else start()
    motion.addEventListener('change', finish)
    return () => {
      disposed = true
      cleanup?.()
      document.removeEventListener('visibilitychange', start)
      motion.removeEventListener('change', finish)
      document.removeEventListener('visibilitychange', finish)
    }
  }, [finished])

  if (finished) return null
  return (
    <canvas
      aria-hidden='true'
      ref={canvas}
      data-new-year-fireworks=''
      className={cn(
        'pointer-events-none fixed inset-0 size-full max-w-none! select-none motion-reduce:hidden print:hidden',
        // Tables can fill the entire console. Blend with their paper instead
        // of obscuring ink, and stay below sticky controls and dialogs.
        inConsole
          ? 'z-1 opacity-45 mix-blend-multiply dark:opacity-55 dark:mix-blend-screen'
          : '-z-10 max-sm:opacity-65'
      )}
    />
  )
}
