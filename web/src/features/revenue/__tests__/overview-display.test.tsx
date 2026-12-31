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
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createInstance } from 'i18next'
import { renderToStaticMarkup } from 'react-dom/server'
import { I18nextProvider, initReactI18next } from 'react-i18next'

import { RevenueOverview } from '../components/revenue-overview'

const i18n = createInstance()
await i18n
  .use(initReactI18next)
  .init({ lng: 'en', resources: { en: { translation: {} } } })

test('renders unified revenue ledger without card duplication and wraps large amounts', () => {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity } },
  })
  client.setQueryDefaults(['revenue', 'platform-summary'], {
    initialData: {
      data: {
        totals: [
          { currency: 'CNY', amount_minor: '123456789', count: 12345 },
          { currency: 'USD', amount_minor: '54321', count: 1 },
        ],
        by_source: [
          {
            source: 'guardian',
            currency: 'CNY',
            amount_minor: '100000000',
            count: 12300,
          },
          {
            source: 'recharge_subscription',
            currency: 'CNY',
            amount_minor: '23456789',
            count: 45,
          },
          {
            source: 'recharge_subscription',
            currency: 'USD',
            amount_minor: '54321',
            count: 1,
          },
        ],
        by_payment_method: [],
        guardian: {
          gross: '100001000',
          platform: '100000000',
          offsite: '1000',
          purchases: '100000000',
          renewals: '1000',
          mac: '0',
          catalog: '100001000',
          buyers: 3,
          renewing_buyers: 1,
        },
        timeline: [],
      },
    },
  })
  client.setQueryDefaults(['revenue', 'external-summary'], {
    initialData: { data: { totals: [], by_source: [], timeline: [] } },
  })
  client.setQueryDefaults(['revenue', 'costs'], {
    initialData: { data: { items: [] } },
  })
  const markup = renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <RevenueOverview />
      </I18nextProvider>
    </QueryClientProvider>
  )
  client.clear()

  assert.match(markup, /data-revenue-summary-panel="true"/)
  assert.match(markup, /Revenue structure/)
  assert.match(markup, /Guardian revenue[\s\S]*?CNY 1,000,000\.00/)
  assert.match(
    markup,
    /Recharge and subscription revenue[\s\S]*?CNY 234,567\.89/
  )
  assert.match(markup, /Profit margin/)
  assert.doesNotMatch(markup, /USD 543\.21/)

  const summary = markup.indexOf('data-revenue-summary-panel="true"')
  const charts = markup.indexOf('Revenue analysis')
  const structure = markup.indexOf('Revenue structure')
  const guardian = markup.indexOf('Guardian gross receipts')
  const costs = markup.indexOf('data-revenue-cost-editor="true"')
  assert.ok(summary < charts && charts < structure)
  assert.ok(charts < guardian && guardian < costs)
  assert.match(markup, /Guardian gross receipts[\s\S]*?CNY 1,000,010\.00/)
  assert.match(markup, /Offsite payment[\s\S]*?CNY 10\.00/)
  assert.match(markup, /1 \/ 3 · 33\.33%/)
  // Each source gets a dedicated line for share and amount on narrow cards.
  const narrowAmounts = markup.match(/@max-md\/sources:justify-between/g)
  assert.equal(narrowAmounts?.length, 4)

  const values = [
    ...markup.matchAll(/<p class="([^"]*)">CNY 1,234,567\.89<\/p>/g),
  ]
  assert.equal(values.length, 3)
  for (const [, classes] of values) {
    assert.doesNotMatch(classes, /truncate|overflow-hidden|text-ellipsis/)
    assert.match(classes, /wrap-anywhere/)
  }
})
