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
import { Check, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { RichContent } from '@/components/rich-content'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { buildNotificationDocument } from './notification-document'
import type { NotificationFeedItem } from './notification-feed'

export function NotificationContent(props: { item: NotificationFeedItem }) {
  if (props.item.source === 'global' && props.item.kind === 'html') {
    return (
      <NotificationHTML content={props.item.content} title={props.item.title} />
    )
  }
  return <RichContent breaks content={props.item.content} />
}

type NotificationHTMLProps = {
  content: string
  title?: string
  actions?: { close: () => void; read: () => void }
}

export function NotificationHTMLDialog(
  props: NotificationHTMLProps & {
    actions: NonNullable<NotificationHTMLProps['actions']>
  }
) {
  const { t } = useTranslation()
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) props.actions.close()
      }}
      title={props.title || t('Global notification')}
      showCloseButton={false}
      overlayClassName='z-[70]'
      contentClassName='z-[71] gap-0 overflow-hidden rounded-[1rem] bg-transparent p-0 ring-0 sm:max-w-[34rem] sm:p-0'
      headerClassName='sr-only'
      scrollAreaClassName='no-scrollbar'
      bodyClassName='py-0'
    >
      <NotificationHTML {...props} />
    </Dialog>
  )
}

export function NotificationHTML({
  content,
  title,
  actions,
}: NotificationHTMLProps) {
  const { t } = useTranslation()
  const interactive = Boolean(actions)
  const doc = useMemo(
    () => buildNotificationDocument(content, title, interactive),
    [content, title, interactive]
  )
  const [frame, setFrame] = useState<Document | null>(null)

  useEffect(() => {
    if (!frame) return
    const root = frame.documentElement
    const resize = () => {
      const element = frame.defaultView?.frameElement
      if (element instanceof HTMLIFrameElement) {
        const height = Math.ceil(root.getBoundingClientRect().height)
        element.style.height = `${Math.min(height, 8192)}px`
      }
    }
    resize()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(resize)
    observer.observe(root)
    return () => observer.disconnect()
  }, [frame])

  // The frame never runs scripts. The host handles these two actions only
  // inside the active notification, including keyboard activation.
  useEffect(() => {
    if (!frame || !actions) return
    const close = frame.querySelector(
      'button[data-notification-action="close"]'
    )
    const read = frame.querySelector('button[data-notification-action="read"]')
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') actions.close()
    }
    close?.addEventListener('click', actions.close)
    read?.addEventListener('click', actions.read)
    frame.addEventListener('keydown', handleKey)
    return () => {
      close?.removeEventListener('click', actions.close)
      read?.removeEventListener('click', actions.read)
      frame.removeEventListener('keydown', handleKey)
    }
  }, [frame, actions])

  return (
    <>
      <iframe
        title={t('Notification content')}
        className={cn(
          'block min-h-6 w-full border-0 dark:bg-white',
          interactive ? 'max-h-[calc(100dvh-6rem)] bg-white' : 'rounded-md'
        )}
        referrerPolicy='no-referrer'
        sandbox='allow-same-origin allow-popups allow-popups-to-escape-sandbox'
        srcDoc={doc.html}
        onLoad={(event) => setFrame(event.currentTarget.contentDocument)}
      />
      {actions && (!doc.close || !doc.read) && (
        <div className='bg-popover flex justify-end gap-2 p-3'>
          {!doc.close && (
            <Button
              type='button'
              variant='secondary'
              size='sm'
              onClick={actions.close}
            >
              <X aria-hidden />
              {t('Close')}
            </Button>
          )}
          {!doc.read && (
            <Button type='button' size='sm' onClick={actions.read}>
              <Check aria-hidden />
              {t('Mark as read')}
            </Button>
          )}
        </div>
      )}
    </>
  )
}
