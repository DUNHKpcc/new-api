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
  expect(scroll).toHaveClass('min-h-0')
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
