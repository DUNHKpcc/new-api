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
import { PrinciplesSection } from '../components/principles-section'

afterEach(cleanup)

test('distinguishes ready-made account setup from personal identity checks in the homepage rules', () => {
  render(<PrinciplesSection />)

  const rule = screen
    .getByRole('heading', { name: 'Money and accounts stay with you' })
    .closest('li')
  expect(rule).toHaveTextContent(/For your own account.*KYC and OAuth/)
  expect(rule).toHaveTextContent(/ready-made accounts.*including for bundles/)
  expect(rule).toHaveTextContent(/identity checks and authorization yourself/)
  expect(screen.getByText('KYC done on your behalf')).toBeInTheDocument()
})

async function renderHero() {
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
}

test('labels the services call to action as Claude Suite and describes the services in an out-of-flow mascot bubble', async () => {
  await renderHero()

  const suite = screen.getByRole('button', { name: 'Claude Suite' })
  expect(suite).toHaveAttribute('href', '/guardian/services')
  const description =
    'Find environment setup, custom-built Claude accounts, and other Claude services here.'
  expect(screen.getByText(description)).toHaveClass('absolute')
  expect(suite).toHaveAccessibleDescription(description)
})

test('links the Mythos action beside Claude Suite to the CVP catalog without starting checkout', async () => {
  await renderHero()

  const suite = screen.getByRole('button', { name: 'Claude Suite' })
  const mythos = screen.getByRole('button', { name: 'Unlock Mythos' })
  expect(
    suite.compareDocumentPosition(mythos) & Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy()
  expect(mythos).toHaveAttribute(
    'href',
    '/guardian/services?filter=cvp#catalog'
  )
  expect(mythos.querySelector('img')).toHaveAttribute(
    'src',
    '/images/guardian/claude-color.png'
  )
})

test('shows GitHub clone and view totals without the snapshot caption', async () => {
  await renderHero()

  const stars = screen.getByRole('link', { name: 'Star on GitHub' })
  expect(stars).toHaveAttribute(
    'href',
    'https://github.com/DUNHKpcc/Claude-Guardian'
  )
  expect(stars).toHaveClass('font-semibold', 'border')
  expect(
    screen.getByText('GitHub clones').nextElementSibling
  ).toHaveTextContent('3,093')
  expect(screen.getByText('GitHub views').nextElementSibling).toHaveTextContent(
    '2,841'
  )
  expect(screen.queryByText(/GitHub traffic snapshot/)).not.toBeInTheDocument()
})
