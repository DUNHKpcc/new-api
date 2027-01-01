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
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactElement } from 'react'
import { afterEach, expect, it } from 'vitest'

import { ThemeProvider } from '@/context/theme-provider'
import { useAuthStore } from '@/stores/auth-store'

import { GuardianShell } from '../components/guardian-shell'

const clients: QueryClient[] = []

afterEach(() => {
  cleanup()
  useAuthStore.getState().auth.setUser(null)
  clients.forEach((client) => client.clear())
  clients.length = 0
})

function renderGuardianHeader(openCommunity = false) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  clients.push(client)

  const root = createRootRoute()
  const guardianRoute = createRoute({
    getParentRoute: () => root,
    path: '/guardian',
    component: function ConnectTestRoute(): ReactElement {
      return (
        <GuardianShell openCommunity={openCommunity}>
          <p>Guardian content</p>
        </GuardianShell>
      )
    },
  })
  const servicesRoute = createRoute({
    getParentRoute: () => root,
    path: '/guardian/services',
    component: () => <div />,
  })
  const supportRoute = createRoute({
    getParentRoute: () => root,
    path: '/support',
    component: () => <div />,
  })

  const router = createRouter({
    routeTree: root.addChildren([guardianRoute, servicesRoute, supportRoute]),
    history: createMemoryHistory({ initialEntries: ['/guardian'] }),
  })

  render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <RouterProvider router={router} />
      </ThemeProvider>
    </QueryClientProvider>
  )
}

it('opens the Connect to us dialog from the header with the environment-setup QR and both QQ groups', async () => {
  renderGuardianHeader()

  expect(document.querySelector('#connect')).toBeNull()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

  const trigger = await screen.findByRole('button', { name: 'Connect to us' })
  await userEvent.click(trigger)

  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByText('Connect to us')).toBeVisible()
  expect(within(dialog).getByText('Claude & AI Community Group')).toBeVisible()
  expect(
    within(dialog).getByRole('img', {
      name: 'Environment setup group QR code',
    })
  ).toBeVisible()
  expect(
    within(dialog).getByText('Environment Setup Exclusive Group')
  ).toBeVisible()

  const telegram = within(dialog).getByRole('link', {
    name: 'Join Telegram group',
  })
  expect(telegram).toHaveAttribute('href', 'https://t.me/+q4D4_Qf_FIs5NDk1')
  expect(telegram).toHaveAttribute('target', '_blank')
  expect(telegram).toHaveAttribute('rel', 'noopener noreferrer')

  const groupList = within(dialog).getByRole('list', {
    name: 'QQ group numbers',
  })
  const items = within(groupList).getAllByRole('listitem')
  expect(items).toHaveLength(2)
  expect(within(items[0]).getByText('Group 2')).toBeVisible()
  expect(within(items[0]).getByText('1048450370')).toBeVisible()
  expect(within(items[0]).getByText('Recommended')).toBeVisible()
  expect(within(items[1]).getByText('Group 1')).toBeVisible()
  expect(within(items[1]).getByText('1124987353')).toBeVisible()
  expect(within(items[1]).getByText('Full')).toBeVisible()

  expect(
    within(dialog).getByRole('link', { name: 'More support channels' })
  ).toHaveAttribute('href', '/support')
})

it('groups the signed-in profile and orders links in that order', async () => {
  useAuthStore.getState().auth.setUser({
    id: 1,
    username: 'alice',
    display_name: 'Alice A',
    role: 1,
  })
  renderGuardianHeader()
  const header = within(await screen.findByRole('banner'))
  const account = within(header.getByRole('group', { name: 'Account' }))
  const links = account.getAllByRole('link')
  expect(links).toHaveLength(2)
  expect(links[0]).toHaveAccessibleName('alice')
  expect(links[0]).toHaveAttribute('href', '/profile')
  expect(links[1]).toHaveAccessibleName('My orders')
  expect(links[1]).toHaveAttribute('href', '/guardian/orders')
})

it('keeps the sign-in shortcut for visitors without showing an empty account group', async () => {
  renderGuardianHeader()
  const header = within(await screen.findByRole('banner'))
  expect(header.queryByRole('group', { name: 'Account' })).toBeNull()
  expect(header.getByText('Sign in').closest('a')).toHaveAttribute(
    'href',
    '/sign-in?redirect=%2Fguardian%2Forders'
  )
})

it('opens the existing community QR code from email and lets users dismiss it', async () => {
  renderGuardianHeader(true)
  const dialog = await screen.findByRole('dialog')
  expect(within(dialog).getByText('1048450370')).toBeVisible()
  expect(
    within(dialog).getByRole('img', { name: 'Environment setup group QR code' })
  ).toBeVisible()
  await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }))
  await waitFor(() =>
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  )
})
