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
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'

import { getGuardianCatalog } from '../api'
import { CheckoutDialog } from '../components/checkout-dialog'
import type { GuardianService } from '../types'

vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api')>()),
  getGuardianCatalog: vi.fn(async () => ({
    after_sales_terms: { deployment: 'Deployment terms', mac: 'Mac terms' },
    services: [],
    pay_methods: [],
    purchase_enabled: true,
  })),
}))

const navigate = vi.fn()
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useNavigate: () => navigate,
}))

const service: GuardianService = {
  id: 4,
  title: 'VPS dev machine',
  subtitle: 'Turn a VPS into a Claude Code workstation',
  description: 'First paragraph.\n\nSecond paragraph.',
  features: ['Ubuntu 24.04'],
  price_cents: 59900,
  delivery_note: '1-3 days',
  badge: '',
  route: 'vps',
  enabled: true,
  sort_order: 0,
  created_at: 1,
  updated_at: 1,
}
const payMethods = [
  { type: 'alipay', name: 'Alipay' },
  { type: 'wxpay', name: 'WeChat Pay' },
]

beforeEach(() => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: { discovery_channel: '' } },
  })
})

const clients: QueryClient[] = []
function renderDialog(node: ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  clients.push(client)
  return render(
    <QueryClientProvider client={client}>{node}</QueryClientProvider>
  )
}

afterEach(() => {
  cleanup()
  clients.forEach((client) => client.clear())
  clients.length = 0
  navigate.mockReset()
  vi.restoreAllMocks()
})

it('caps desktop checkout size while keeping both columns independently scrollable', () => {
  renderDialog(
    <CheckoutDialog
      service={service}
      payMethods={payMethods}
      onClose={vi.fn()}
    />
  )

  const dialog = screen.getByRole('dialog')
  expect(dialog).toHaveClass('lg:max-h-[min(86dvh,56rem)]', 'lg:max-w-[60rem]')
  expect(dialog).not.toHaveClass('lg:h-[calc(100dvh-2rem)]')
  const form = screen.getByLabelText('Contact').closest('form')
  expect(form).toHaveClass('lg:grid-cols-2')
  const columns = form?.children ?? []
  expect(columns).toHaveLength(2)
  for (const column of columns) {
    expect(column).toHaveClass('lg:min-h-0', 'lg:overflow-y-auto')
  }
  expect(form).not.toContainElement(
    screen.getByRole('button', { name: /^Pay / })
  )
})

it.each([
  ['Claude Pro', [], false, false],
  ['Premium AI Ultra', [], false, false],
  ['New account', ['guardian:account'], false, false],
  ['New bundle', ['guardian:bundle'], false, false],
  ['Claude Max', ['guardian:setup'], true, true],
  ['Claude Ultra', ['guardian:form:both'], true, true],
  ['VPS', ['guardian:form:none'], false, false],
  ['Route only', ['guardian:form:route'], true, false],
  ['OS only', ['guardian:form:os'], false, true],
] as const)(
  'shows the configured environment fields for %s',
  (title, tags, route, os) => {
    renderDialog(
      <CheckoutDialog
        service={{ ...service, title, tags: [...tags] }}
        payMethods={payMethods}
        onClose={vi.fn()}
      />
    )
    expect(!!screen.queryByLabelText('Route')).toBe(route)
    expect(!!screen.queryByLabelText('Operating system')).toBe(os)
    expect(screen.getByLabelText('Contact')).toBeVisible()
  }
)

it('submits a ready-made account without asking the buyer for a device', async () => {
  const post = vi.spyOn(api, 'post').mockRejectedValue(new Error('Unavailable'))
  renderDialog(
    <CheckoutDialog
      service={{ ...service, title: 'Claude Max', route: 'any' }}
      payMethods={payMethods}
      onClose={vi.fn()}
    />
  )
  await userEvent.selectOptions(
    screen.getByLabelText('How did you hear about us?'),
    'github'
  )
  await userEvent.type(screen.getByLabelText('Contact'), '@buyer')
  await userEvent.click(
    await screen.findByRole('checkbox', {
      name: 'I have read and agree to the after-sales terms',
    })
  )
  await userEvent.click(screen.getByRole('button', { name: 'Pay ¥599' }))
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/guardian/orders',
      expect.objectContaining({
        service_id: service.id,
        route: 'unsure',
        os: 'other',
        contact: '@buyer',
        discovery_channel: 'github',
        accept_after_sales_terms: true,
      })
    )
  )
})

it.each(['vps', 'mac_mini'] as const)(
  'creates the %s order and opens the epay form on submit',
  async (route) => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        success: true,
        message: '',
        data: {
          trade_no: 'SVCUSR1NOabc1761500000',
          pay_url: 'https://pay.example.com/submit.php',
          pay_params: { pid: '1001', sign: 'signed' },
        },
      },
    })
    const submit = vi
      .spyOn(HTMLFormElement.prototype, 'submit')
      .mockImplementation(() => undefined)
    const onClose = vi.fn()
    renderDialog(
      <CheckoutDialog
        service={{
          ...service,
          route,
          annual_price_cents: 500000,
          invoice_enabled: route === 'mac_mini',
        }}
        billingPeriod='yearly'
        payMethods={payMethods}
        onClose={onClose}
      />
    )

    expect(
      screen.getByRole('button', {
        name: route === 'mac_mini' ? 'Pay ¥5,000' : 'Pay ¥599',
      })
    ).toBeVisible()
    await userEvent.selectOptions(
      screen.getByLabelText('How did you hear about us?'),
      'github'
    )
    if (route === 'mac_mini') {
      await userEvent.type(
        screen.getByLabelText('Invoice information'),
        'Company name / invoice details'
      )
    } else {
      expect(
        screen.queryByLabelText('Invoice information')
      ).not.toBeInTheDocument()
    }
    await userEvent.type(screen.getByLabelText('Contact'), '@guardian_user')
    await userEvent.click(screen.getByRole('radio', { name: 'WeChat Pay' }))
    await userEvent.click(
      await screen.findByRole('checkbox', {
        name: 'I have read and agree to the after-sales terms',
      })
    )
    await userEvent.click(screen.getByRole('button', { name: /^Pay / }))

    await waitFor(() => expect(submit).toHaveBeenCalledTimes(1))
    expect(post).toHaveBeenCalledWith('/api/guardian/orders', {
      ...(route === 'mac_mini' ? { billing_period: 'yearly' } : {}),
      invoice_information:
        route === 'mac_mini' ? 'Company name / invoice details' : undefined,
      service_id: 4,
      accept_after_sales_terms: true,
      after_sales_terms:
        route === 'mac_mini' ? 'Mac terms' : 'Deployment terms',
      discovery_channel: 'github',
      payment_method: 'wxpay',
      route,
      os: 'macos',
      contact_type: 'telegram',
      contact: '@guardian_user',
      note: '',
    })
    const form = submit.mock.contexts[0] as HTMLFormElement
    expect(form.action).toBe('https://pay.example.com/submit.php')
    expect(form.method).toBe('post')
    expect(
      Object.fromEntries(
        new FormData(form) as unknown as Iterable<[string, string]>
      )
    ).toEqual({ pid: '1001', sign: 'signed' })
    expect(onClose).toHaveBeenCalled()
    expect(navigate).toHaveBeenCalledWith({ to: '/guardian/orders' })
  }
)

it('blocks submission and flags the note when it contains a subscription link', async () => {
  const post = vi.spyOn(api, 'post')
  renderDialog(
    <CheckoutDialog
      service={service}
      payMethods={payMethods}
      onClose={() => undefined}
    />
  )

  await userEvent.type(screen.getByLabelText('Contact'), '@guardian_user')
  await userEvent.type(
    screen.getByLabelText('Note (optional)'),
    'my node is vmess://abcdef'
  )
  await userEvent.click(
    await screen.findByRole('checkbox', {
      name: 'I have read and agree to the after-sales terms',
    })
  )
  await userEvent.click(screen.getByRole('button', { name: /^Pay / }))

  expect(
    await screen.findByText(
      'Do not include passwords, keys or subscription links'
    )
  ).toBeVisible()
  expect(screen.getByLabelText('Note (optional)')).toHaveAttribute(
    'aria-invalid',
    'true'
  )
  expect(post).not.toHaveBeenCalled()
})

it('preselects the route the service was built for', () => {
  renderDialog(
    <CheckoutDialog
      service={{ ...service, route: 'vm' }}
      payMethods={payMethods}
      onClose={() => undefined}
    />
  )
  expect(screen.getByLabelText('Route')).toHaveValue('vm')
  expect(
    screen.queryByRole('option', { name: 'Overseas Mac mini' })
  ).not.toBeInTheDocument()
  expect(screen.getByRole('radio', { name: 'Alipay' })).toBeChecked()
})

it('uses the Mac mini route and macOS without showing environment selectors', () => {
  renderDialog(
    <CheckoutDialog
      service={{ ...service, route: 'mac_mini' }}
      payMethods={payMethods}
      onClose={() => undefined}
    />
  )
  expect(screen.queryByLabelText('Route')).not.toBeInTheDocument()
  expect(screen.queryByLabelText('Operating system')).not.toBeInTheDocument()
  expect(screen.getByRole('dialog')).toBeVisible()
})

it.each([
  { name: 'Pro', field: 'add_claude_pro', total: '¥5,200' },
  { name: 'MAX', field: 'add_claude_max', total: '¥6,000' },
  { name: 'Ultra', field: 'add_claude_ultra', total: '¥7,500' },
])(
  'charges $name once, allows removal, and keeps the add-ons mutually exclusive',
  async ({ name, field, total }) => {
    const post = vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        success: true,
        data: {
          trade_no: 'ADDON-ORDER',
          pay_url: 'https://pay.example.com/submit.php',
          pay_params: {},
        },
      },
    })
    vi.spyOn(HTMLFormElement.prototype, 'submit').mockImplementation(
      () => undefined
    )
    renderDialog(
      <CheckoutDialog
        service={{
          ...service,
          route: 'mac_mini',
          annual_price_cents: 500000,
          claude_pro_price_cents: 20000,
          claude_max_price_cents: 100000,
          claude_ultra_price_cents: 250000,
        }}
        billingPeriod='yearly'
        payMethods={payMethods}
        onClose={() => undefined}
      />
    )
    const addon = screen.getByRole('checkbox', {
      name: `Add Claude ${name} subscription`,
    })
    const other = screen.getByRole('checkbox', {
      name: `Add Claude ${name === 'MAX' ? 'Ultra' : 'MAX'} subscription`,
    })
    expect(addon).not.toBeChecked()
    expect(screen.queryByText(/US\$/)).not.toBeInTheDocument()
    await userEvent.click(other)
    await userEvent.click(addon)
    expect(other).not.toBeChecked()
    expect(screen.getByRole('button', { name: `Pay ${total}` })).toBeVisible()
    addon.focus()
    await userEvent.keyboard('[Space]')
    expect(screen.getByRole('button', { name: 'Pay ¥5,000' })).toBeVisible()
    await userEvent.click(addon)
    await userEvent.selectOptions(
      screen.getByLabelText('How did you hear about us?'),
      'github'
    )
    await userEvent.type(screen.getByLabelText('Contact'), '@guardian_user')
    await userEvent.click(
      await screen.findByRole('checkbox', {
        name: 'I have read and agree to the after-sales terms',
      })
    )
    await userEvent.click(screen.getByRole('button', { name: `Pay ${total}` }))
    await waitFor(() => expect(post).toHaveBeenCalledOnce())
    expect(post.mock.calls[0][1]).toMatchObject({
      billing_period: 'yearly',
      [field]: true,
    })
    expect(post.mock.calls[0][1]).not.toHaveProperty(
      field === 'add_claude_max' ? 'add_claude_ultra' : 'add_claude_max'
    )
    expect(post.mock.calls[0][1]).not.toHaveProperty('claude_max_price_cents')
    expect(post.mock.calls[0][1]).not.toHaveProperty('claude_ultra_price_cents')
  }
)

it('confirms the discounted service total with the server without applying it to renewals', async () => {
  const post = vi
    .spyOn(api, 'post')
    .mockRejectedValue(new Error('Payment unavailable'))
  const product = {
    ...service,
    offer_price_cents: 54901,
    offer_label: 'New Year',
  }
  const view = renderDialog(
    <CheckoutDialog
      service={product}
      payMethods={payMethods}
      onClose={vi.fn()}
    />
  )
  expect(screen.getByText('New Year · Save ¥49.99')).toBeVisible()
  expect(screen.getByText('¥599').tagName).toBe('DEL')
  await userEvent.selectOptions(
    screen.getByLabelText('How did you hear about us?'),
    'github'
  )
  await userEvent.type(screen.getByLabelText('Contact'), '@example')
  await userEvent.click(
    await screen.findByRole('checkbox', {
      name: 'I have read and agree to the after-sales terms',
    })
  )
  await userEvent.click(screen.getByRole('button', { name: 'Pay ¥549.01' }))
  await waitFor(() => expect(post).toHaveBeenCalledOnce())
  expect(post.mock.calls[0][1]).toMatchObject({
    service_id: service.id,
    expected_amount_cents: 54901,
  })
  expect(post.mock.calls[0][1]).not.toHaveProperty('offer_price_cents')
  view.unmount()
  renderDialog(
    <CheckoutDialog
      customerServiceId={42}
      service={product}
      payMethods={payMethods}
      onClose={vi.fn()}
    />
  )
  expect(screen.getByRole('button', { name: 'Pay ¥599' })).toBeVisible()
  expect(screen.queryByText(/New Year/)).not.toBeInTheDocument()
})

it('submits the owned service and platform price after accepting after-sales terms', async () => {
  const post = vi
    .spyOn(api, 'post')
    .mockRejectedValue(new Error('Payment unavailable'))
  renderDialog(
    <CheckoutDialog
      service={{ ...service, route: 'mac_mini' }}
      customerServiceId={19}
      payMethods={[payMethods[0]]}
      onClose={vi.fn()}
    />
  )
  const cards = screen
    .getAllByRole('checkbox')
    .filter((item) =>
      item.getAttribute('aria-describedby')?.endsWith('-description')
    )
  for (const card of cards) {
    expect(card.parentElement?.querySelector('label')).toHaveClass(
      'h-full',
      'min-h-36'
    )
    expect(card.parentElement?.parentElement).toHaveClass(
      'auto-rows-fr',
      'grid-cols-3'
    )
  }
  expect(screen.getByRole('button', { name: /^Pay / })).toBeDisabled()
  await userEvent.selectOptions(
    screen.getByLabelText('How did you hear about us?'),
    'qq'
  )
  await userEvent.type(screen.getByLabelText('Contact'), '@customer')
  await userEvent.click(
    await screen.findByRole('checkbox', {
      name: 'I have read and agree to the after-sales terms',
    })
  )
  await userEvent.click(screen.getByRole('button', { name: /^Pay / }))
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/guardian/orders',
      expect.objectContaining({
        customer_service_id: 19,
        expected_amount_cents: 59900,
      })
    )
  )
})

it('requires a discovery channel before opening payment and keeps contact input', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: { discovery_channel: '' } },
  })
  const post = vi.spyOn(api, 'post')
  renderDialog(
    <CheckoutDialog
      service={service}
      payMethods={payMethods}
      onClose={() => undefined}
    />
  )
  await userEvent.type(screen.getByLabelText('Contact'), '@customer')
  await userEvent.click(
    await screen.findByRole('checkbox', {
      name: 'I have read and agree to the after-sales terms',
    })
  )
  await userEvent.click(screen.getByRole('button', { name: /^Pay / }))
  expect(await screen.findByText('Choose how you heard about us')).toBeVisible()
  expect(screen.getByLabelText('Contact')).toHaveValue('@customer')
  expect(post).not.toHaveBeenCalled()
})

it('prefills the previous discovery channel and allows changing it', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { success: true, data: { discovery_channel: 'linuxdo' } },
  })
  renderDialog(
    <CheckoutDialog
      service={service}
      payMethods={payMethods}
      onClose={() => undefined}
    />
  )
  await waitFor(() =>
    expect(screen.getByLabelText('How did you hear about us?')).toHaveValue(
      'linuxdo'
    )
  )
  await userEvent.selectOptions(
    screen.getByLabelText('How did you hear about us?'),
    'other'
  )
  expect(screen.getByLabelText('How did you hear about us?')).toHaveValue(
    'other'
  )
})

it('disables an out-of-stock add-on and blocks submitting a stale selected add-on', () => {
  renderDialog(
    <CheckoutDialog
      service={{
        ...service,
        route: 'mac_mini',
        claude_pro_price_cents: 20000,
        claude_pro_out_of_stock: true,
      }}
      addClaudePro
      payMethods={payMethods}
      onClose={() => undefined}
    />
  )
  expect(
    screen.getByRole('checkbox', { name: 'Add Claude Pro subscription' })
  ).toHaveAttribute('aria-disabled', 'true')
  const cards = screen
    .getAllByRole('checkbox')
    .filter((item) =>
      item.getAttribute('aria-describedby')?.endsWith('-description')
    )
  for (const card of cards) {
    expect(card.parentElement?.querySelector('label')).toHaveClass(
      'h-full',
      'min-h-36'
    )
    expect(card.parentElement?.parentElement).toHaveClass(
      'auto-rows-fr',
      'grid-cols-3'
    )
  }
  expect(screen.getByRole('button', { name: /^Pay / })).toBeDisabled()
  expect(
    screen.getByText(
      'The selected service or add-on is out of stock. Please choose again.'
    )
  ).toHaveAttribute('role', 'alert')
})

it('highlights the existing consent line without extra text until the user checks it', async () => {
  const post = vi.spyOn(api, 'post').mockRejectedValue(new Error('test only'))
  renderDialog(
    <CheckoutDialog
      service={service}
      payMethods={payMethods}
      onClose={() => undefined}
    />
  )
  expect(await screen.findByText('Deployment terms')).toBeVisible()
  const pay = screen.getByRole('button', { name: /^Pay / })
  const consent = screen.getByRole('checkbox', {
    name: 'I have read and agree to the after-sales terms',
  })
  const dialog = screen.getByRole('dialog')
  const originalText = dialog.textContent
  expect(consent).not.toHaveAttribute('aria-invalid', 'true')
  await userEvent.click(pay)
  expect(dialog.textContent).toBe(originalText)
  expect(consent).toHaveFocus()
  expect(consent).not.toBeChecked()
  expect(consent).toHaveAttribute('aria-invalid', 'true')
  expect(consent).toHaveAttribute('aria-required', 'true')
  expect(post).not.toHaveBeenCalled()

  await userEvent.keyboard('[Space]')
  expect(consent).toBeChecked()
  expect(consent).not.toHaveAttribute('aria-invalid', 'true')
  expect(post).not.toHaveBeenCalled()
})

it('requires new consent when the displayed terms change and keeps the entered details', async () => {
  const post = vi.spyOn(api, 'post').mockRejectedValue(new Error('test only'))
  renderDialog(
    <CheckoutDialog
      service={service}
      payMethods={payMethods}
      onClose={vi.fn()}
    />
  )
  const consent = await screen.findByRole('checkbox', {
    name: 'I have read and agree to the after-sales terms',
  })
  const pay = screen.getByRole('button', { name: /^Pay / })
  await userEvent.selectOptions(
    screen.getByLabelText('How did you hear about us?'),
    'github'
  )
  await userEvent.type(screen.getByLabelText('Contact'), '@buyer')
  await userEvent.click(consent)
  expect(consent).toBeChecked()
  act(() => {
    clients[0].setQueryData(['guardian', 'checkout-terms'], {
      after_sales_terms: { deployment: 'Updated terms', mac: 'Mac terms' },
    })
  })
  expect(await screen.findByText('Updated terms')).toBeVisible()
  expect(consent).not.toBeChecked()
  await userEvent.click(pay)
  expect(consent).toHaveAttribute('aria-invalid', 'true')
  expect(screen.getByLabelText('Contact')).toHaveValue('@buyer')
  expect(post).not.toHaveBeenCalled()
  await userEvent.click(consent)
  await userEvent.click(pay)
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
  expect(post).toHaveBeenCalledWith(
    '/api/guardian/orders',
    expect.objectContaining({
      accept_after_sales_terms: true,
      after_sales_terms: 'Updated terms',
    })
  )
})

it('blocks ordering when the category has no terms', async () => {
  vi.mocked(getGuardianCatalog).mockResolvedValueOnce({
    after_sales_terms: { deployment: '', mac: 'Mac terms' },
    services: [],
    pay_methods: [],
    purchase_enabled: true,
  })
  renderDialog(
    <CheckoutDialog
      service={service}
      payMethods={payMethods}
      onClose={() => undefined}
    />
  )
  expect(
    await screen.findByText(
      'After-sales terms are unavailable. Ordering is temporarily disabled.'
    )
  ).toBeVisible()
  expect(screen.getByRole('button', { name: /^Pay / })).toBeDisabled()
})

it('requires an IP option and charges only the monthly price despite legacy prices', async () => {
  const post = vi.spyOn(api, 'post').mockRejectedValue(new Error('test only'))
  renderDialog(
    <CheckoutDialog
      service={{
        ...service,
        title: 'Premium AI Pro',
        tags: ['guardian:custom'],
        ip_enabled: true,
        ip_options: [
          {
            id: 'residential',
            name: 'Residential IP',
            description: 'One month',
            price_cents: 5000,
            quarter_price_cents: 14000,
            annual_price_cents: 50000,
            enabled: true,
          },
          {
            id: 'dc',
            name: 'Datacenter IP',
            description: '',
            price_cents: 2000,
            quarter_price_cents: 5500,
            annual_price_cents: 20000,
            enabled: true,
          },
          {
            id: 'disabled',
            name: 'Disabled IP',
            description: '',
            price_cents: 1000,
            quarter_price_cents: 2700,
            annual_price_cents: 10000,
            enabled: false,
          },
        ],
      }}
      payMethods={payMethods}
      onClose={() => undefined}
    />
  )
  expect(screen.getByRole('button', { name: 'Pay ¥599' })).toBeDisabled()
  expect(
    screen.queryByRole('radio', { name: 'Disabled IP' })
  ).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('radio', { name: /Residential IP/ }))
  expect(screen.getByRole('button', { name: 'Pay ¥649' })).toBeVisible()
  expect(
    screen.queryByRole('radio', { name: 'No IP add-on' })
  ).not.toBeInTheDocument()
  expect(
    screen.queryByRole('radiogroup', { name: 'IP billing period' })
  ).not.toBeInTheDocument()
  expect(
    screen.queryByRole('radio', { name: /Quarterly|Yearly/ })
  ).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('radio', { name: /Datacenter IP/ }))
  expect(screen.getByRole('button', { name: 'Pay ¥619' })).toBeVisible()
  await userEvent.click(screen.getByRole('radio', { name: /Residential IP/ }))
  await userEvent.selectOptions(
    screen.getByLabelText('How did you hear about us?'),
    'github'
  )
  await userEvent.type(screen.getByLabelText('Contact'), '@buyer')
  await userEvent.click(
    await screen.findByRole('checkbox', {
      name: 'I have read and agree to the after-sales terms',
    })
  )
  await userEvent.click(screen.getByRole('button', { name: 'Pay ¥649' }))
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith(
      '/api/guardian/orders',
      expect.objectContaining({
        ip_option_id: 'residential',
        ip_billing_period: 'monthly',
        expected_amount_cents: 64900,
      })
    )
  )
  expect(post.mock.calls[0][1]).not.toHaveProperty('ip_option_price_cents')
})

it('blocks ordering when required IP has no available plans', async () => {
  renderDialog(
    <CheckoutDialog
      service={{ ...service, ip_enabled: true, ip_options: [] }}
      payMethods={payMethods}
      onClose={() => undefined}
    />
  )
  expect(
    screen.getByText('No IP plans available. Ordering is temporarily disabled.')
  ).toBeVisible()
  await userEvent.click(
    await screen.findByRole('checkbox', {
      name: 'I have read and agree to the after-sales terms',
    })
  )
  expect(screen.getByRole('button', { name: /^Pay / })).toBeDisabled()
})

it('renders colored payment brand icons while preserving accessible radio names', () => {
  renderDialog(
    <CheckoutDialog
      service={service}
      payMethods={[
        { type: 'alipay', name: 'Alipay' },
        { type: 'paypal', name: 'PayPal' },
        { type: 'wxpay', name: 'WeChat Pay' },
      ]}
      onClose={() => undefined}
    />
  )

  expect(screen.getByRole('radio', { name: 'Alipay' })).toBeInTheDocument()
  expect(screen.getByRole('radio', { name: 'PayPal' })).toBeInTheDocument()
  expect(screen.getByRole('radio', { name: 'WeChat Pay' })).toBeInTheDocument()
  expect(
    document.querySelector('svg[data-payment-brand="alipay"]')
  ).toHaveAttribute('aria-hidden', 'true')
  expect(
    document.querySelector('svg[data-payment-brand="paypal"]')
  ).toHaveAttribute('aria-hidden', 'true')
  expect(
    document.querySelector('svg[data-payment-brand="wxpay"]')
  ).toHaveAttribute('aria-hidden', 'true')
})
