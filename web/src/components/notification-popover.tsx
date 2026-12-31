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
import {
  BadgePercent,
  Bell,
  Check,
  CheckCheck,
  Gift,
  Megaphone,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { ConsoleOnboardingPanel } from '@/components/layout/components/console-onboarding'
import { useConsoleOnboarding } from '@/components/layout/components/console-onboarding-context'
import { NotificationContent } from '@/components/notifications/notification-content'
import type {
  NotificationFeedItem,
  NotificationSite,
} from '@/components/notifications/notification-feed'
import { partitionNotificationItems } from '@/components/notifications/notification-sections'
import { RichContent } from '@/components/rich-content'
import { Button } from '@/components/ui/button'
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { LotteryCard } from '@/features/lottery/lottery-card'
import { useNotifications } from '@/hooks/use-notifications'
import { getAnnouncementColorClass } from '@/lib/colors'
import { formatDateTimeObject } from '@/lib/time'
import { cn } from '@/lib/utils'
import {
  useHiddenNotificationKeys,
  useNotificationStore,
} from '@/stores/notification-store'

import { getNotificationImageClass } from './notifications/image-layout'

type NotificationListProps = {
  items: NotificationFeedItem[]
  loading: boolean
  emptyMessage: string
  emptyIcon?: ReactNode
  onMarkRead: (item: NotificationFeedItem) => void
}

function NotificationList(props: NotificationListProps) {
  const { t } = useTranslation()

  if (props.loading) {
    return (
      <div className='text-muted-foreground flex h-[min(52vh,28rem)] items-center justify-center text-sm'>
        {t('Loading...')}
      </div>
    )
  }

  if (props.items.length === 0) {
    return (
      <div className='text-muted-foreground flex h-48 flex-col items-center justify-center gap-2 text-sm'>
        {props.emptyIcon ?? <Megaphone className='size-5' aria-hidden='true' />}
        <span>{props.emptyMessage}</span>
      </div>
    )
  }

  return (
    <ScrollArea className='notification-scroll-area h-[min(52vh,28rem)]'>
      <div className='divide-y'>
        {props.items.map((item) => {
          let sourceLabel = t('Timeline')
          let sourceMarker: ReactNode = (
            <span
              className={cn(
                'size-2 shrink-0 rounded-full',
                getAnnouncementColorClass(item.type)
              )}
              aria-hidden='true'
            />
          )
          if (item.source === 'notice') {
            sourceLabel = t('Notice')
            sourceMarker = (
              <Bell
                className='text-primary size-3.5 shrink-0'
                aria-hidden='true'
              />
            )
          } else if (item.source === 'global') {
            sourceLabel = t('Global')
            sourceMarker = (
              <Bell
                className='text-destructive size-3.5 shrink-0'
                aria-hidden='true'
              />
            )
          } else if (item.source === 'discount') {
            sourceLabel = t('Discount')
            sourceMarker = (
              <BadgePercent
                className='text-destructive size-3.5 shrink-0'
                aria-hidden='true'
              />
            )
          } else if (item.source === 'lottery') {
            sourceLabel = t('Lottery')
            sourceMarker = (
              <Gift
                className='text-primary size-3.5 shrink-0'
                aria-hidden='true'
              />
            )
          }

          const publishedAt = item.publishDate
            ? new Date(item.publishDate)
            : null
          const publishedLabel =
            publishedAt && !Number.isNaN(publishedAt.getTime())
              ? formatDateTimeObject(publishedAt)
              : ''

          return (
            <article
              key={item.key}
              className={cn('px-3 py-3', item.unread && 'bg-primary/[0.04]')}
            >
              <div className='mb-2 flex items-center gap-2'>
                {sourceMarker}
                <span className='text-muted-foreground text-xs font-medium'>
                  {sourceLabel}
                </span>
                {publishedLabel ? (
                  <time className='text-muted-foreground/70 ms-auto text-xs'>
                    {publishedLabel}
                  </time>
                ) : null}
                {item.unread ? (
                  <Button
                    type='button'
                    variant='ghost'
                    size='icon-sm'
                    className='ms-auto'
                    aria-label={t('Mark as read')}
                    onClick={() => props.onMarkRead(item)}
                  >
                    <Check aria-hidden='true' />
                  </Button>
                ) : null}
              </div>
              {item.title ? (
                <h3 className='mb-2 text-sm font-semibold break-words'>
                  {item.title}
                </h3>
              ) : null}
              {item.image ? (
                <img
                  src={item.image}
                  alt={
                    item.title ||
                    t(
                      item.source === 'lottery'
                        ? 'Lottery image'
                        : 'Announcement image'
                    )
                  }
                  className={cn(
                    'mb-3 w-full rounded-md border',
                    getNotificationImageClass(item.source)
                  )}
                />
              ) : null}
              <div className='text-sm leading-6 break-words'>
                <NotificationContent item={item} />
              </div>
              {item.extra ? (
                <div className='text-muted-foreground mt-2 text-xs'>
                  <RichContent breaks content={item.extra} />
                </div>
              ) : null}
              {item.lottery ? <LotteryCard lottery={item.lottery} /> : null}
              {item.winnerInfo && !item.lottery ? (
                <div className='bg-muted/40 mt-3 rounded-md border p-2.5 text-xs'>
                  <p className='mb-1 font-medium'>{t('Winning information')}</p>
                  <RichContent breaks content={item.winnerInfo} />
                </div>
              ) : null}
            </article>
          )
        })}
      </div>
    </ScrollArea>
  )
}

type NotificationPopoverProps = {
  site?: NotificationSite
  className?: string
}

export function NotificationPopover(props: NotificationPopoverProps) {
  const { t } = useTranslation()
  const lotteryOnboarding = useConsoleOnboarding('lottery')
  const site = props.site ?? 'main'
  const guardian = site === 'guardian'
  const notifications = useNotifications(site)
  const hidden = useHiddenNotificationKeys(site) !== null
  const setHiddenKeys = useNotificationStore(
    (state) => state.setHiddenFloatingKeys
  )
  const [open, setOpen] = useState(false)
  const [activeTab, setActiveTab] = useState('notice')
  const sections = partitionNotificationItems(notifications.items)
  if (guardian && !sections.global.length) return null
  const label = guardian
    ? t('Guardian notifications')
    : t('System Announcements')
  const hasLottery = !notifications.loading && sections.lottery.length > 0
  const showLotteryGuide = !guardian && lotteryOnboarding.isActive
  const showLotteryTrigger = hasLottery || showLotteryGuide
  const unreadLotteryCount = hasLottery
    ? sections.lottery.filter((item) => item.unread).length
    : 0
  const hasUnreadNotifications = notifications.unreadItems.some(
    (item) => item.source !== 'lottery'
  )

  const globalList = (
    <NotificationList
      items={sections.global}
      loading={notifications.loading}
      emptyMessage={t('No global notifications')}
      onMarkRead={notifications.markAsRead}
    />
  )

  return (
    <Popover
      open={showLotteryGuide || open}
      onOpenChange={(nextOpen) => {
        if (showLotteryGuide && !nextOpen) {
          lotteryOnboarding.complete()
          setOpen(false)
          return
        }

        setOpen(nextOpen)
        if (nextOpen && hasLottery) setActiveTab('lottery')
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type='button'
            variant='ghost'
            size='icon'
            className={cn(
              'relative size-9 overflow-visible data-[lottery-active=true]:w-auto',
              showLotteryTrigger && 'h-9 w-auto min-w-9 gap-1.5 px-2.5',
              props.className
            )}
            aria-label={label}
            data-notification-entry='header'
            data-notification-unread={
              hasUnreadNotifications ? 'true' : undefined
            }
            data-lottery-active={showLotteryTrigger ? 'true' : undefined}
            data-lottery-unread={unreadLotteryCount > 0 ? 'true' : undefined}
          />
        }
      >
        <Bell
          data-notification-icon='true'
          className={cn(
            'size-[1.2rem]',
            hasUnreadNotifications && 'text-destructive topbar-alert-icon'
          )}
          aria-hidden='true'
        />
        {showLotteryTrigger ? (
          <>
            <span
              className='bg-foreground/30 h-4 w-px shrink-0'
              aria-hidden='true'
            />
            <Gift
              data-lottery-icon='true'
              className={cn(
                'size-[1.2rem]',
                unreadLotteryCount > 0 && 'text-destructive topbar-alert-icon'
              )}
              aria-hidden='true'
            />
            <span className='hidden text-xs font-semibold xl:inline'>
              {t('Lottery')}
            </span>
          </>
        ) : null}
      </PopoverTrigger>

      <PopoverContent
        align='end'
        sideOffset={8}
        className={
          showLotteryGuide
            ? 'border-foreground w-[min(18rem,calc(100vw-1.5rem))] border-2'
            : 'w-[min(26rem,calc(100vw-1rem))] gap-3 p-3'
        }
      >
        {showLotteryGuide ? (
          <ConsoleOnboardingPanel
            icon={Gift}
            title={t('Lottery')}
            description={t(
              'Open the lottery panel to view current rewards and winners.'
            )}
            actionLabel={t('View Lottery')}
            dismissLabel={t('Dismiss lottery guide')}
            onAction={() => {
              lotteryOnboarding.complete()
              setActiveTab('lottery')
              setOpen(true)
            }}
            onDismiss={() => {
              lotteryOnboarding.complete()
              setOpen(false)
            }}
          />
        ) : (
          <>
            <PopoverHeader className='gap-1 px-1'>
              <PopoverTitle>{label}</PopoverTitle>
              {!guardian && (
                <p className='text-muted-foreground text-xs'>
                  {t('Latest platform updates and notices')}
                </p>
              )}
            </PopoverHeader>

            {guardian ? (
              globalList
            ) : (
              <Tabs value={activeTab} onValueChange={setActiveTab}>
                <TabsList className='grid w-full grid-cols-4'>
                  <TabsTrigger value='notice' className='gap-1.5'>
                    <Bell className='size-3.5' aria-hidden='true' />
                    {t('Notice')}
                  </TabsTrigger>
                  <TabsTrigger value='timeline' className='gap-1.5'>
                    <Megaphone className='size-3.5' aria-hidden='true' />
                    {t('Timeline')}
                  </TabsTrigger>
                  <TabsTrigger value='global' className='gap-1.5'>
                    <Bell className='size-3.5' aria-hidden='true' />
                    {t('Global')}
                  </TabsTrigger>
                  <TabsTrigger value='lottery' className='gap-1.5'>
                    <Gift className='size-3.5' aria-hidden='true' />
                    {t('Lottery')}
                  </TabsTrigger>
                </TabsList>

                <TabsContent value='notice' className='mt-2'>
                  <NotificationList
                    items={sections.notice}
                    loading={notifications.loading}
                    emptyMessage={t('No announcements at this time')}
                    onMarkRead={notifications.markAsRead}
                  />
                </TabsContent>

                <TabsContent value='timeline' className='mt-2'>
                  <NotificationList
                    items={sections.timeline}
                    loading={notifications.loading}
                    emptyMessage={t('No system announcements')}
                    onMarkRead={notifications.markAsRead}
                  />
                </TabsContent>

                <TabsContent value='global' className='mt-2'>
                  {globalList}
                </TabsContent>

                <TabsContent value='lottery' className='mt-2'>
                  <NotificationList
                    items={sections.lottery}
                    loading={notifications.loading}
                    emptyMessage={t('No lottery content at this time')}
                    emptyIcon={<Gift className='size-5' aria-hidden='true' />}
                    onMarkRead={notifications.markAsRead}
                  />
                </TabsContent>
              </Tabs>
            )}

            {hidden && (
              <Button
                variant='outline'
                size='sm'
                className='w-full'
                onClick={() => setHiddenKeys(null, site)}
              >
                {t('Show floating notifications')}
              </Button>
            )}
            <div className='flex justify-between gap-2'>
              <Button
                type='button'
                variant='outline'
                size='sm'
                disabled={
                  notifications.loading || notifications.unreadCount === 0
                }
                onClick={notifications.markAllAsRead}
              >
                <CheckCheck aria-hidden='true' />
                {t('Mark all as read')}
              </Button>
              <Button type='button' size='sm' onClick={() => setOpen(false)}>
                {t('Close')}
              </Button>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}
