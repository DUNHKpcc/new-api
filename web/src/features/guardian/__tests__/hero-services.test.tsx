import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { cleanup, render, screen } from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { afterEach, expect, test } from 'vitest'

import { GuardianHero } from '../components/hero'

afterEach(cleanup)

test('labels the services call to action as Claude Suite and describes the services in an out-of-flow mascot bubble', async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { enabled: false } },
  })
  const i18n = createInstance()
  await i18n.init({ lng: 'en', resources: { en: { translation: {} } } })
  const root = createRootRoute()
  const guardian = createRoute({
    getParentRoute: () => root,
    path: '/guardian',
    component: GuardianHero,
  })
  const router = createRouter({
    routeTree: root.addChildren([guardian]),
    history: createMemoryHistory({ initialEntries: ['/guardian'] }),
  })
  await router.load()

  render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </QueryClientProvider>
  )

  const suite = screen.getByRole('button', { name: 'Claude Suite' })
  expect(suite).toHaveAttribute('href', '/guardian/services')
  const description =
    'Find environment setup, custom-built Claude accounts, and other Claude services here.'
  expect(screen.getByText(description)).toHaveClass('absolute')
  expect(suite).toHaveAccessibleDescription(description)
})
