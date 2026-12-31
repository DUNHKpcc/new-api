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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it } from 'vitest'

import { NotificationPopover } from '@/components/notification-popover'
import { useNotificationStore } from '@/stores/notification-store'

import { GlobalNotificationCenter } from '../global-notification-center'

let client: QueryClient

function renderCenter() {
  return render(
    <QueryClientProvider client={client}>
      <GlobalNotificationCenter />
    </QueryClientProvider>
  )
}

const statusWithGlobal = {
  global_notifications_enabled: true,
  global_notifications: [
    { id: 1, title: 'Update', image: '/poster.jpg', content: 'Message' },
  ],
}

beforeEach(() => {
  client = new QueryClient()
  client.setQueryData(['status'], { global_notifications_enabled: false })
  client.setQueryData(['notice'], { success: true, data: '' })
  client.setQueryData(['lottery-items'], { success: true, data: [] })
  Object.defineProperty(document, 'elementsFromPoint', {
    configurable: true,
    value: () => [],
  })
})

afterEach(() => {
  Reflect.deleteProperty(document, 'elementsFromPoint')
  cleanup()
  client.clear()
  useNotificationStore.setState(useNotificationStore.getInitialState())
  localStorage.clear()
})

it('keeps the close and read controls outside the scrolling body for tall global images', async () => {
  client.setQueryData(['status'], statusWithGlobal)
  renderCenter()
  const dialog = await screen.findByRole('dialog', { name: 'Update' })
  expect(dialog).toHaveClass(
    'max-h-[var(--dialog-available-height,calc(100dvh-2rem))]',
    'bg-popover'
  )
  const image = within(dialog).getByRole('img')
  expect(image).toHaveClass('object-contain', 'max-h-[45dvh]')
  const scroll = image.closest('.overflow-y-auto')
  expect(scroll).toHaveClass('min-h-0', 'no-scrollbar')
  expect(scroll).not.toContainElement(
    within(dialog).getByRole('button', { name: 'Close' })
  )
  expect(scroll).not.toContainElement(
    within(dialog).getByRole('button', { name: 'Mark as read' })
  )
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(screen.getByRole('button', { name: /Unread: Update/ })).toBeVisible()
})

it('hides existing notifications without reading them and returns on a revised notice after remount', async () => {
  client.setQueryData(['notice'], { success: true, data: 'Maintenance' })
  const first = renderCenter()
  await userEvent.click(
    screen.getByRole('button', { name: 'Hide until the next notification' })
  )
  expect(screen.queryByRole('complementary')).toBeNull()
  first.unmount()
  renderCenter()
  expect(screen.queryByRole('complementary')).toBeNull()
  client.setQueryData(['notice'], {
    success: true,
    data: 'Maintenance complete',
  })
  expect(
    await screen.findByRole('button', { name: /Unread: Maintenance complete/ })
  ).toBeVisible()
})

it('keeps an open announcement visible during an unrelated notification refresh', async () => {
  client.setQueryData(['status'], statusWithGlobal)
  renderCenter()
  await screen.findByRole('dialog', { name: 'Update' })
  client.setQueryData(['notice'], { success: true, data: 'Another notice' })
  await waitFor(() => expect(document.body).toHaveTextContent('Another notice'))
  const dialog = screen.getByRole('dialog', { name: 'Update' })
  await userEvent.click(
    within(dialog).getByRole('button', { name: 'Mark as read' })
  )
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(screen.queryByRole('button', { name: /Unread: Update/ })).toBeNull()
  expect(
    screen.getByRole('button', { name: /Unread: Another notice/ })
  ).toBeVisible()
})

it('allows restoring the hidden entry from the header without marking a notice read', async () => {
  client.setQueryData(['notice'], { success: true, data: 'Maintenance' })
  render(
    <QueryClientProvider client={client}>
      <NotificationPopover />
      <GlobalNotificationCenter />
    </QueryClientProvider>
  )
  await userEvent.click(
    screen.getByRole('button', { name: 'Hide until the next notification' })
  )
  await userEvent.click(
    screen.getByRole('button', { name: 'System Announcements' })
  )
  await userEvent.click(
    await screen.findByRole('button', { name: 'Show floating notifications' })
  )
  await userEvent.keyboard('{Escape}')
  expect(
    await screen.findByRole('button', { name: /Unread: Maintenance/ })
  ).toBeVisible()
})

const scopedMessage = {
  id: 7,
  kind: 'html',
  title: 'Site bulletin',
  content:
    '<style>.caption{font-size:18px}</style><p class="caption">New &amp; improved</p><img src="/poster.png" alt="Poster">',
}

function renderSite(site: 'main' | 'guardian') {
  return render(
    <QueryClientProvider client={client}>
      <GlobalNotificationCenter site={site} />
    </QueryClientProvider>
  )
}

it('shows only Guardian HTML and ignores cached main-site notices, timeline and lottery data', async () => {
  client.setQueryData(['status'], {
    ...statusWithGlobal,
    global_notifications_by_site: true,
    guardian_global_notifications_enabled: true,
    announcements_enabled: true,
    announcements: [{ id: 2, content: 'Main timeline' }],
    discount_notice: 'Main discount',
  })
  client.setQueryData(['notice'], { success: true, data: 'Main notice' })
  client.setQueryData(['lottery-items'], {
    success: true,
    data: [{ id: 3, title: 'Main draw', content: 'Only main', winnerInfo: '' }],
  })
  client.setQueryData(['global-notifications', 'guardian'], [scopedMessage])
  renderSite('guardian')
  const dialog = await screen.findByRole('dialog', {
    name: scopedMessage.title,
  })
  const body = within(dialog).getByTitle('Notification content')
  expect(dialog).toHaveClass('rounded-[1rem]', 'overflow-hidden')
  expect(body.closest('.overflow-y-auto')).toHaveClass('no-scrollbar')
  expect(body.getAttribute('srcdoc')).toContain('font-size:18px')
  expect(body.getAttribute('srcdoc')).toContain('/poster.png')
  expect(body.getAttribute('sandbox')).not.toContain('allow-scripts')
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(
    screen.getByRole('button', { name: /Unread: Site bulletin New & improved/ })
  ).toBeVisible()
  expect(document.body).not.toHaveTextContent(/Main |font-size|Update Message/)
})

it('never falls back to main notifications when Guardian is empty or switched off', () => {
  client.setQueryData(['status'], {
    ...statusWithGlobal,
    global_notifications_by_site: true,
    guardian_global_notifications_enabled: false,
  })
  client.setQueryData(['global-notifications', 'guardian'], [scopedMessage])
  const first = renderSite('guardian')
  expect(screen.queryByRole('complementary')).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
  first.unmount()
  client.setQueryData(['status'], {
    ...statusWithGlobal,
    global_notifications_by_site: true,
    guardian_global_notifications_enabled: true,
  })
  client.setQueryData(['global-notifications', 'guardian'], [])
  renderSite('guardian')
  expect(screen.queryByRole('complementary')).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('isolates seen, read and floating visibility even for identical messages on both sites', async () => {
  client.setQueryData(['status'], {
    global_notifications_by_site: true,
    global_notifications_enabled: true,
    guardian_global_notifications_enabled: true,
  })
  client.setQueryData(['global-notifications', 'main'], [scopedMessage])
  client.setQueryData(['global-notifications', 'guardian'], [scopedMessage])
  const main = renderSite('main')
  await userEvent.click(
    within(await screen.findByRole('dialog')).getByRole('button', {
      name: 'Mark as read',
    })
  )
  await userEvent.click(
    screen.getByRole('button', { name: 'Hide until the next notification' })
  )
  main.unmount()
  const guardian = renderSite('guardian')
  expect(
    await screen.findByRole('dialog', { name: scopedMessage.title })
  ).toBeVisible()
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(
    screen.getByRole('button', { name: /Unread: Site bulletin/ })
  ).toBeVisible()
  guardian.unmount()
  renderSite('main')
  expect(screen.queryByRole('complementary')).toBeNull()
  expect(screen.queryByRole('dialog')).toBeNull()
})

it('shows HTML without a surrounding title, border or duplicate controls and keeps missing controls available', async () => {
  client.setQueryData(['status'], {
    global_notifications_by_site: true,
    guardian_global_notifications_enabled: true,
  })
  const withClose = {
    ...scopedMessage,
    content:
      '<button type="button" data-notification-action="close">Custom close</button><p>Just the message</p>',
  }
  client.setQueryData(['global-notifications', 'guardian'], [withClose])
  renderSite('guardian')
  const dialog = within(
    await screen.findByRole('dialog', { name: scopedMessage.title })
  )
  expect(dialog.queryByRole('button', { name: 'Close' })).toBeNull()
  expect(
    dialog.getByTitle('Notification content').getAttribute('srcdoc')
  ).toContain('Custom close')
  await userEvent.click(dialog.getByRole('button', { name: 'Mark as read' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(
    useNotificationStore.getState().readGlobalNotificationKeys
  ).toHaveLength(1)
})
