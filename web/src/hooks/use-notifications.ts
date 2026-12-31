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
import { useQuery } from '@tanstack/react-query'
import { useCallback, useEffect, useMemo } from 'react'

import {
  buildNotificationFeed,
  getAnnouncementNotificationKey,
  getLotteryNotificationKey,
  getUnreadNotificationItems,
  migrateLegacyAnnouncementReadKeys,
  type AnnouncementNotification,
  type NotificationFeedItem,
  type NotificationSite,
} from '@/components/notifications/notification-feed'
import { getLotteryItems } from '@/features/lottery/api'
import { useStatus } from '@/hooks/use-status'
import { api, getNotice } from '@/lib/api'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useNotificationStore } from '@/stores/notification-store'

const NOTIFICATION_REFRESH_INTERVAL_MS = 60 * 1000

/**
 * Subscribe to every notification source used by the header and floating
 * center. Keeping the feed assembly here gives each consumer identical read
 * state and ordering semantics.
 */
export function useNotifications(site: NotificationSite = 'main') {
  const isMain = site === 'main'
  const { data: noticeResponse, isLoading: noticeLoading } = useQuery({
    queryKey: ['notice'],
    enabled: isMain,
    // Business-error payloads must reject so a failed request cannot be shown
    // as a blank, already-read notice.
    queryFn: async () => requireServerSuccess(await getNotice()),
    staleTime: 1000 * 60 * 5,
    refetchInterval: NOTIFICATION_REFRESH_INTERVAL_MS,
  })
  const { data: lotteryResponse, isLoading: lotteryLoading } = useQuery({
    queryKey: ['lottery-items'],
    enabled: isMain,
    queryFn: getLotteryItems,
    staleTime: 1000 * 60 * 5,
    refetchInterval: NOTIFICATION_REFRESH_INTERVAL_MS,
  })

  // useStatus intentionally uses the shared status cache. The cache's stale
  // policy avoids duplicate /api/status requests across the application.
  const { status, loading: statusLoading } = useStatus({
    refetchInterval: NOTIFICATION_REFRESH_INTERVAL_MS,
  })
  const announcementsEnabled = isMain && status?.announcements_enabled === true
  const globalNotificationsEnabled = isMain
    ? status?.global_notifications_enabled === true
    : status?.guardian_global_notifications_enabled === true
  const bySite = status?.global_notifications_by_site === true
  const { data: siteNotifications, isLoading: siteLoading } = useQuery({
    queryKey: ['global-notifications', site],
    enabled: bySite && globalNotificationsEnabled,
    queryFn: async () => {
      const response = await api.get<{
        success: boolean
        message: string
        data: AnnouncementNotification[]
      }>(`/api/global-notifications/${site}`, {
        headers: { 'Cache-Control': null },
      })
      return requireServerSuccess(response.data).data
    },
    staleTime: NOTIFICATION_REFRESH_INTERVAL_MS,
    refetchInterval: NOTIFICATION_REFRESH_INTERVAL_MS,
  })
  const announcements = useMemo(() => {
    if (!announcementsEnabled) return []
    return ((status?.announcements || []) as AnnouncementNotification[]).slice(
      0,
      20
    )
  }, [announcementsEnabled, status?.announcements])
  const globalNotifications = useMemo(() => {
    if (!globalNotificationsEnabled) return []
    if (bySite) return siteNotifications ?? []
    // A cached status from an older server only contains main-site notices.
    if (!isMain || !Array.isArray(status?.global_notifications)) return []
    return status.global_notifications.slice(
      0,
      20
    ) as AnnouncementNotification[]
  }, [
    bySite,
    globalNotificationsEnabled,
    isMain,
    siteNotifications,
    status?.global_notifications,
  ])
  const lotteries = useMemo(
    () =>
      isMain && lotteryResponse?.success ? lotteryResponse.data || [] : [],
    [isMain, lotteryResponse]
  )

  const {
    lastReadDiscountNotice,
    lastReadNotice,
    readAnnouncementKeys,
    readGlobalNotificationKeys,
    readLotteryKeys,
    markDiscountNoticeRead,
    markNoticeRead,
    markAnnouncementsRead,
    markGlobalNotificationsRead,
    replaceAnnouncementReadKeys,
    markLotteriesRead,
  } = useNotificationStore()

  const noticeContent =
    isMain && noticeResponse?.success ? (noticeResponse.data || '').trim() : ''
  const discountNoticeContent = isMain
    ? (status?.discount_notice?.trim() ?? '')
    : ''

  useEffect(() => {
    if (statusLoading || !announcementsEnabled) return

    const migratedKeys = migrateLegacyAnnouncementReadKeys(
      readAnnouncementKeys,
      announcements
    )
    if (migratedKeys !== readAnnouncementKeys) {
      replaceAnnouncementReadKeys(migratedKeys)
    }
  }, [
    announcements,
    announcementsEnabled,
    readAnnouncementKeys,
    replaceAnnouncementReadKeys,
    statusLoading,
  ])

  const items = useMemo(
    () =>
      buildNotificationFeed({
        site,
        discountNotice: discountNoticeContent,
        notice: noticeContent,
        announcements,
        globalNotifications,
        lastReadDiscountNotice,
        lastReadNotice,
        readAnnouncementKeys,
        readGlobalNotificationKeys,
        lotteries,
        readLotteryKeys,
      }),
    [
      site,
      announcements,
      globalNotifications,
      discountNoticeContent,
      lastReadDiscountNotice,
      lastReadNotice,
      noticeContent,
      readAnnouncementKeys,
      readGlobalNotificationKeys,
      readLotteryKeys,
      lotteries,
    ]
  )
  const loading =
    (isMain && (noticeLoading || lotteryLoading)) ||
    statusLoading ||
    siteLoading
  const unreadItems = useMemo(
    () => getUnreadNotificationItems(items, loading),
    [items, loading]
  )

  const markAsRead = useCallback(
    (item: NotificationFeedItem) => {
      if (!item.unread) return

      if (item.source === 'discount') {
        markDiscountNoticeRead(item.content)
        return
      }
      if (item.source === 'notice') {
        markNoticeRead(item.content)
        return
      }
      if (item.source === 'lottery') {
        markLotteriesRead([item.key])
        return
      }
      if (item.source === 'global') {
        markGlobalNotificationsRead([item.key])
        return
      }
      markAnnouncementsRead([item.key])
    },
    [
      markAnnouncementsRead,
      markGlobalNotificationsRead,
      markDiscountNoticeRead,
      markLotteriesRead,
      markNoticeRead,
    ]
  )

  const markAsReadByKey = useCallback(
    (key: string) => {
      const item = items.find((candidate) => candidate.key === key)
      if (item) markAsRead(item)
    },
    [items, markAsRead]
  )

  const markAllAsRead = useCallback(() => {
    if (loading) return

    if (discountNoticeContent) {
      markDiscountNoticeRead(discountNoticeContent)
    }
    if (noticeContent) {
      markNoticeRead(noticeContent)
    }
    if (announcements.length > 0) {
      markAnnouncementsRead(
        announcements.map((announcement) =>
          getAnnouncementNotificationKey(announcement)
        )
      )
    }
    const globals = items.filter(
      (item) => item.source === 'global' && item.unread
    )
    if (globals.length > 0) {
      markGlobalNotificationsRead(globals.map((item) => item.key))
    }
    if (lotteries.length > 0) {
      markLotteriesRead(lotteries.map(getLotteryNotificationKey))
    }
  }, [
    announcements,
    items,
    discountNoticeContent,
    lotteries,
    markAnnouncementsRead,
    markGlobalNotificationsRead,
    markDiscountNoticeRead,
    markLotteriesRead,
    markNoticeRead,
    noticeContent,
    loading,
  ])

  return {
    items,
    loading,
    unreadItems,
    unreadCount: unreadItems.length,
    markAsRead,
    markAsReadByKey,
    markAllAsRead,
  }
}
