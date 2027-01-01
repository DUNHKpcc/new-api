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
import { Maximize, Minimize } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'

function subscribe(onChange: () => void) {
  document.addEventListener('fullscreenchange', onChange)
  return () => document.removeEventListener('fullscreenchange', onChange)
}

function getFullscreenState() {
  if (
    !document.fullscreenEnabled ||
    typeof document.documentElement.requestFullscreen !== 'function' ||
    typeof document.exitFullscreen !== 'function'
  ) {
    return null
  }
  return document.fullscreenElement === document.documentElement
}

export function FullscreenButton() {
  const { t } = useTranslation()
  const active = useSyncExternalStore(subscribe, getFullscreenState, () => null)
  if (active === null) return null

  const Icon = active ? Minimize : Maximize
  const label = active ? t('Exit fullscreen') : t('Enter fullscreen')

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement === document.documentElement) {
        await document.exitFullscreen()
      } else {
        await document.documentElement.requestFullscreen({
          navigationUI: 'hide',
        })
      }
    } catch {
      toast.error(t('Failed to change fullscreen mode'))
    }
  }

  return (
    <Button
      type='button'
      variant='ghost'
      size='icon'
      className='pointer-coarse:min-h-11 pointer-coarse:min-w-11'
      aria-label={label}
      title={label}
      onClick={toggleFullscreen}
    >
      <Icon aria-hidden='true' />
    </Button>
  )
}
