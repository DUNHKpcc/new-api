import {
  BadgePercent,
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  Gift,
  Megaphone,
  X,
} from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { RichContent } from '@/components/rich-content'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip'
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
import { LotteryCard } from '@/features/lottery/lottery-card'
import { useNotifications } from '@/hooks/use-notifications'
import { getAnnouncementColorClass } from '@/lib/colors'
import { formatDateTimeObject } from '@/lib/time'
import { cn } from '@/lib/utils'
import {
  useHiddenNotificationKeys,
  useNotificationStore,
} from '@/stores/notification-store'

import { getNotificationImageClass } from './image-layout'
import { globalNotificationCenterLayout } from './layout'
import {
  NotificationContent,
  NotificationHTMLDialog,
} from './notification-content'
import {
  getFloatingNotificationKey,
  getNotificationPreview,
  type NotificationFeedItem,
  type NotificationSite,
} from './notification-feed'
import { useFloatingNotificationPosition } from './use-floating-notification-position'

const NOTIFICATION_FEED_ID = 'global-notification-feed'
const GLOBAL_NOTIFICATION_DISPLAY_PREFIX =
  'global-notification-overlay:v1:seen:'

type NotificationItemProps = {
  item: NotificationFeedItem
  expanded: boolean
  onExpandedChange: (key: string) => void
  onMarkRead: (item: NotificationFeedItem) => void
}

function hasGlobalNotificationBeenDisplayed(key: string): boolean {
  if (typeof window === 'undefined') return false

  try {
    return (
      window.localStorage.getItem(
        `${GLOBAL_NOTIFICATION_DISPLAY_PREFIX}${key}`
      ) === 'true'
    )
  } catch {
    return false
  }
}

function markGlobalNotificationDisplayed(key: string): void {
  if (typeof window === 'undefined') return

  try {
    window.localStorage.setItem(
      `${GLOBAL_NOTIFICATION_DISPLAY_PREFIX}${key}`,
      'true'
    )
  } catch {
    // Storage can be unavailable in private or restricted browser contexts.
  }
}

function GlobalNotificationOverlay({
  notifications,
}: {
  notifications: ReturnType<typeof useNotifications>
}) {
  const { t } = useTranslation()
  const [visibleKey, setVisibleKey] = useState<string | null>(null)
  const evaluatedKeyRef = useRef<string | null>(null)
  const next = useMemo(
    () =>
      notifications.unreadItems.find(
        (item) =>
          item.source === 'global' &&
          !hasGlobalNotificationBeenDisplayed(item.key)
      ) ?? null,
    [notifications.unreadItems]
  )

  // Seen controls future openings. A feed refresh must not dismiss the open dialog.
  const candidate = notifications.unreadItems.find(
    (item) => item.key === visibleKey
  )

  useEffect(() => {
    if (candidate || notifications.loading || !next) return
    if (evaluatedKeyRef.current === next.key) return

    evaluatedKeyRef.current = next.key
    markGlobalNotificationDisplayed(next.key)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVisibleKey(next.key)
  }, [candidate, next, notifications.loading])

  if (!candidate) return null

  const close = () => setVisibleKey(null)
  const read = () => {
    notifications.markAsRead(candidate)
    close()
  }
  if (candidate.kind === 'html') {
    return (
      <NotificationHTMLDialog
        content={candidate.content}
        title={candidate.title}
        actions={{ close, read }}
      />
    )
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) setVisibleKey(null)
      }}
      title={candidate.title || t('Global')}
      overlayClassName='z-[70]'
      contentClassName='z-[71] overflow-y-hidden sm:max-w-[34rem]'
      headerClassName='pe-8'
      titleClassName='line-clamp-2 leading-snug wrap-anywhere'
      scrollAreaClassName='no-scrollbar'
      bodyClassName='space-y-3 wrap-anywhere [&_img]:max-h-[45dvh] [&_img]:max-w-full [&_img]:object-contain'
      footerClassName='py-3 sm:py-3'
      footer={
        <Button type='button' size='sm' onClick={read}>
          <Check aria-hidden='true' />
          {t('Mark as read')}
        </Button>
      }
    >
      {candidate.image && (
        <img
          src={candidate.image}
          alt={candidate.title || t('Announcement image')}
          className='mx-auto block h-auto max-h-[45dvh] max-w-full rounded-md object-contain'
        />
      )}
      {candidate.content && <NotificationContent item={candidate} />}
      {candidate.extra && (
        <div className='text-muted-foreground border-t pt-3 text-xs'>
          <RichContent breaks content={candidate.extra} />
        </div>
      )}
    </Dialog>
  )
}

function NotificationItem(props: NotificationItemProps) {
  const { t } = useTranslation()
  const detailId = `notification-detail-${props.item.key.replaceAll(
    /[^a-zA-Z0-9_-]/g,
    '-'
  )}`
  const preview =
    useMemo(() => getNotificationPreview(props.item), [props.item]) ||
    t('Global notification')
  const publishedAt = props.item.publishDate
    ? new Date(props.item.publishDate)
    : null
  const publishedLabel =
    publishedAt && !Number.isNaN(publishedAt.getTime())
      ? formatDateTimeObject(publishedAt)
      : ''
  let sourceLabel = t('Timeline')
  let sourceMarker: ReactNode = (
    <span
      className={cn(
        'size-2 shrink-0 rounded-full',
        getAnnouncementColorClass(props.item.type)
      )}
      aria-hidden='true'
    />
  )
  if (props.item.source === 'notice') {
    sourceLabel = t('Notice')
    sourceMarker = (
      <span
        className='bg-primary size-2 shrink-0 rounded-full'
        aria-hidden='true'
      />
    )
  } else if (props.item.source === 'global') {
    sourceLabel = t('Global')
    sourceMarker = (
      <Bell className='text-destructive size-3.5 shrink-0' aria-hidden='true' />
    )
  } else if (props.item.source === 'discount') {
    sourceLabel = t('Discount')
    sourceMarker = (
      <BadgePercent
        className='text-destructive size-3.5 shrink-0'
        aria-hidden='true'
      />
    )
  } else if (props.item.source === 'lottery') {
    sourceLabel = t('Lottery')
    sourceMarker = (
      <Gift className='text-primary size-3.5 shrink-0' aria-hidden='true' />
    )
  }

  return (
    <article
      className={cn(
        'relative border-t first:border-t-0',
        props.item.unread && 'bg-primary/[0.04]'
      )}
    >
      <div className='flex items-start'>
        <button
          type='button'
          className='hover:bg-muted/40 focus-visible:ring-ring/50 min-w-0 flex-1 px-3 py-3 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset'
          aria-expanded={props.expanded}
          aria-controls={detailId}
          onClick={() => props.onExpandedChange(props.item.key)}
        >
          <div className='flex items-center gap-2'>
            {sourceMarker}
            <span className='text-muted-foreground text-xs font-medium'>
              {sourceLabel}
            </span>
            {publishedLabel ? (
              <time className='text-muted-foreground/70 ms-auto truncate text-xs'>
                {publishedLabel}
              </time>
            ) : null}
          </div>
          <div className='mt-1.5 flex items-start gap-2'>
            <p
              className={cn(
                'line-clamp-2 min-w-0 flex-1 text-sm leading-5',
                props.item.unread && 'font-medium'
              )}
            >
              {preview}
            </p>
            <ChevronDown
              className={cn(
                'text-muted-foreground mt-0.5 size-4 shrink-0 transition-transform',
                props.expanded && 'rotate-180'
              )}
              aria-hidden='true'
            />
          </div>
        </button>

        {props.item.unread ? (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  variant='ghost'
                  size='icon-sm'
                  className='me-2 mt-2'
                  aria-label={t('Mark as read')}
                  onClick={() => props.onMarkRead(props.item)}
                />
              }
            >
              <Check />
            </TooltipTrigger>
            <TooltipContent>{t('Mark as read')}</TooltipContent>
          </Tooltip>
        ) : null}
      </div>

      {props.expanded ? (
        <div id={detailId} className='bg-muted/20 border-t px-3 py-3 text-sm'>
          {props.item.title ? (
            <h3 className='mb-2 font-semibold break-words'>
              {props.item.title}
            </h3>
          ) : null}
          {props.item.image ? (
            <img
              src={props.item.image}
              alt={
                props.item.title ||
                t(
                  props.item.source === 'lottery'
                    ? 'Lottery image'
                    : 'Announcement image'
                )
              }
              className={cn(
                'mb-3 w-full rounded-md border',
                getNotificationImageClass(props.item.source)
              )}
            />
          ) : null}
          <div className='break-words'>
            <NotificationContent item={props.item} />
          </div>
          {props.item.extra ? (
            <div className='text-muted-foreground mt-2 text-xs'>
              <RichContent breaks content={props.item.extra} />
            </div>
          ) : null}
          {props.item.lottery ? (
            <LotteryCard lottery={props.item.lottery} />
          ) : null}
          {props.item.winnerInfo && !props.item.lottery ? (
            <div className='bg-background mt-3 rounded-md border p-2.5 text-xs'>
              <p className='mb-1 font-medium'>{t('Winning information')}</p>
              <RichContent breaks content={props.item.winnerInfo} />
            </div>
          ) : null}
        </div>
      ) : null}
    </article>
  )
}

type CompactNotificationPreviewProps = {
  item: NotificationFeedItem
  unreadCount?: number
  onOpen: (key: string) => void
}

function CompactNotificationPreview(props: CompactNotificationPreviewProps) {
  const { t } = useTranslation()
  const preview =
    useMemo(() => getNotificationPreview(props.item, 88), [props.item]) ||
    t('Global notification')
  let label = t('Unread')
  if (props.item.source === 'discount') {
    label = t('Discount')
  } else if (props.item.source === 'lottery') {
    label = t('Lottery')
  }
  let marker: ReactNode = (
    <span
      className='bg-destructive size-2 shrink-0 rounded-full'
      aria-hidden='true'
    />
  )
  if (props.item.source === 'discount') {
    marker = (
      <BadgePercent
        className='text-destructive size-4 shrink-0'
        aria-hidden='true'
      />
    )
  } else if (props.item.source === 'lottery') {
    marker = (
      <Gift className='text-primary size-4 shrink-0' aria-hidden='true' />
    )
  }

  return (
    <button
      type='button'
      className={globalNotificationCenterLayout.preview}
      aria-label={`${label}: ${preview}`}
      onClick={() => props.onOpen(props.item.key)}
    >
      <span className='flex items-center gap-2'>
        {marker}
        <span className='text-destructive text-xs font-semibold'>{label}</span>
        {props.unreadCount ? (
          <Badge
            variant='destructive'
            className='ms-auto h-5 min-w-5 px-1.5 tabular-nums'
          >
            {props.unreadCount > 99 ? '99+' : props.unreadCount}
          </Badge>
        ) : null}
      </span>
      <span className={globalNotificationCenterLayout.previewText}>
        {preview}
      </span>
    </button>
  )
}

export function GlobalNotificationCenter(props: { site?: NotificationSite }) {
  const site = props.site ?? 'main'
  const notifications = useNotifications(site)
  const hiddenKeys = useHiddenNotificationKeys(site)
  const setHiddenKeys = useNotificationStore(
    (state) => state.setHiddenFloatingKeys
  )
  const hasNewMessage =
    hiddenKeys !== null &&
    notifications.unreadItems.some(
      (item) => !hiddenKeys.includes(getFloatingNotificationKey(item))
    )

  useEffect(() => {
    if (hasNewMessage) setHiddenKeys(null, site)
  }, [hasNewMessage, setHiddenKeys, site])

  if (site === 'guardian' && notifications.items.length === 0) return null

  return (
    <>
      <GlobalNotificationOverlay notifications={notifications} />
      {hiddenKeys === null && (
        <FloatingNotificationCenter
          notifications={notifications}
          onHide={() =>
            setHiddenKeys(
              notifications.items.map(getFloatingNotificationKey),
              site
            )
          }
        />
      )}
    </>
  )
}

function FloatingNotificationCenter({
  notifications,
  onHide,
}: {
  notifications: ReturnType<typeof useNotifications>
  onHide: () => void
}) {
  const { t } = useTranslation()
  const [expanded, setExpanded] = useState(false)
  const [expandedItemKey, setExpandedItemKey] = useState<string | null>(null)
  const floatingPosition = useFloatingNotificationPosition(expanded)
  const unreadItems = notifications.unreadItems

  const handleItemExpandedChange = (key: string) => {
    if (expandedItemKey !== key) {
      notifications.markAsReadByKey(key)
    }
    setExpandedItemKey((currentKey) => (currentKey === key ? null : key))
  }

  const handlePreviewOpen = (key: string) => {
    notifications.markAsReadByKey(key)
    setExpandedItemKey(key)
    setExpanded(true)
  }

  const hideLabel = t('Hide until the next notification')
  const hideButton = (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant={expanded ? 'ghost' : 'outline'}
            size='icon-sm'
            className={
              expanded
                ? undefined
                : 'pointer-events-auto absolute -start-3 -top-2 size-6 rounded-full shadow-sm'
            }
            aria-label={hideLabel}
            disabled={notifications.loading}
            onClick={onHide}
          />
        }
      >
        <X aria-hidden='true' />
      </TooltipTrigger>
      <TooltipContent>{hideLabel}</TooltipContent>
    </Tooltip>
  )

  let feedContent: ReactNode
  if (notifications.loading) {
    feedContent = (
      <div className='text-muted-foreground flex min-h-24 items-center justify-center px-4 text-sm'>
        {t('Loading...')}
      </div>
    )
  } else if (notifications.items.length === 0) {
    feedContent = (
      <div className='text-muted-foreground flex min-h-24 flex-col items-center justify-center gap-2 px-4 text-sm'>
        <Megaphone className='size-5' aria-hidden='true' />
        <span>{t('No system announcements')}</span>
      </div>
    )
  } else {
    feedContent = notifications.items.map((item) => (
      <NotificationItem
        key={item.key}
        item={item}
        expanded={expandedItemKey === item.key}
        onExpandedChange={handleItemExpandedChange}
        onMarkRead={notifications.markAsRead}
      />
    ))
  }

  return (
    <aside
      ref={floatingPosition.rootRef}
      className={cn(
        globalNotificationCenterLayout.root,
        floatingPosition.dragging
          ? 'transition-none'
          : 'transition-[bottom] duration-200'
      )}
      style={floatingPosition.style}
      aria-label={t('Notifications')}
      data-floating-action='notification'
    >
      <TooltipProvider delay={150}>
        <AnimatePresence
          initial={false}
          mode={globalNotificationCenterLayout.presenceMode}
        >
          {expanded ? (
            <motion.div
              key='expanded-notification-center'
              initial={globalNotificationCenterLayout.motion.initial}
              animate={globalNotificationCenterLayout.motion.animate}
              exit={globalNotificationCenterLayout.motion.exit}
              transition={globalNotificationCenterLayout.motion.transition}
              style={{
                transformOrigin: globalNotificationCenterLayout.motionOrigin,
              }}
              className={globalNotificationCenterLayout.panel}
            >
              <div className='flex h-11 items-center border-b px-2'>
                <button
                  type='button'
                  className='hover:bg-muted focus-visible:ring-ring/50 flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left transition-colors outline-none focus-visible:ring-2'
                  aria-expanded='true'
                  aria-controls={NOTIFICATION_FEED_ID}
                  onClick={() => setExpanded(false)}
                >
                  <Bell className='size-4 shrink-0' aria-hidden='true' />
                  <span className='truncate text-sm font-semibold'>
                    {t('Notifications')}
                  </span>
                  {notifications.unreadCount > 0 ? (
                    <Badge
                      variant='destructive'
                      className='h-5 min-w-5 px-1.5 tabular-nums'
                    >
                      {notifications.unreadCount > 99
                        ? '99+'
                        : notifications.unreadCount}
                    </Badge>
                  ) : null}
                </button>

                {notifications.unreadCount > 0 ? (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          variant='ghost'
                          size='icon-sm'
                          disabled={notifications.loading}
                          aria-label={t('Mark all as read')}
                          onClick={notifications.markAllAsRead}
                        />
                      }
                    >
                      <CheckCheck />
                    </TooltipTrigger>
                    <TooltipContent>{t('Mark all as read')}</TooltipContent>
                  </Tooltip>
                ) : null}

                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        variant='ghost'
                        size='icon-sm'
                        aria-label={t('Collapse')}
                        onClick={() => setExpanded(false)}
                      />
                    }
                  >
                    <ChevronDown className='rotate-180' />
                  </TooltipTrigger>
                  <TooltipContent>{t('Collapse')}</TooltipContent>
                </Tooltip>
                {hideButton}
              </div>

              <div
                id={NOTIFICATION_FEED_ID}
                className={globalNotificationCenterLayout.feed}
              >
                {feedContent}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key='compact-notification-center'
              initial={globalNotificationCenterLayout.motion.initial}
              animate={globalNotificationCenterLayout.motion.animate}
              exit={globalNotificationCenterLayout.motion.exit}
              transition={globalNotificationCenterLayout.motion.transition}
              style={{
                transformOrigin: globalNotificationCenterLayout.motionOrigin,
              }}
              className='flex flex-col items-end gap-2'
            >
              {unreadItems.length > 0 ? (
                <div
                  className={globalNotificationCenterLayout.unreadList}
                  role='region'
                  aria-label={t('Notifications')}
                >
                  {unreadItems.map((item, index) => (
                    <CompactNotificationPreview
                      key={item.key}
                      item={item}
                      unreadCount={
                        index === 0 ? notifications.unreadCount : undefined
                      }
                      onOpen={handlePreviewOpen}
                    />
                  ))}
                </div>
              ) : null}

              <div className='relative'>
                <Button
                  variant='outline'
                  className={globalNotificationCenterLayout.trigger}
                  aria-expanded='false'
                  aria-controls={NOTIFICATION_FEED_ID}
                  aria-keyshortcuts='ArrowUp ArrowDown'
                  onPointerDown={floatingPosition.handlePointerDown}
                  onPointerMove={floatingPosition.handlePointerMove}
                  onPointerUp={floatingPosition.finishDragging}
                  onPointerCancel={floatingPosition.cancelDragging}
                  onKeyDown={floatingPosition.handleKeyDown}
                  onClick={() => {
                    if (floatingPosition.shouldOpenFromTrigger()) {
                      setExpanded(true)
                    }
                  }}
                >
                  <Bell
                    className={cn(
                      globalNotificationCenterLayout.triggerIcon,
                      notifications.unreadCount > 0 &&
                        'text-destructive topbar-alert-icon'
                    )}
                    aria-hidden='true'
                  />
                  <span className='text-xs leading-none'>
                    {t('Notifications')}
                  </span>
                  {notifications.unreadCount > 0 ? (
                    <span
                      className='bg-destructive ring-background absolute -top-1 -right-1 size-2.5 rounded-full ring-2'
                      aria-hidden='true'
                    />
                  ) : null}
                </Button>
                {hideButton}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </TooltipProvider>
    </aside>
  )
}
