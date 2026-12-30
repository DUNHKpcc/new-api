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
import { describe, test } from 'node:test'

import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { createInstance } from 'i18next'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { I18nextProvider, initReactI18next } from 'react-i18next'

import type { PlanRecord } from '@/features/subscriptions/types'

import type { PricingModel } from '../../types'
import { PricingLayout } from '../pricing-layout'
import { SubscriptionPlanEstimate } from '../subscription-plan-estimate'

const estimateModel: PricingModel = {
  id: 10,
  model_name: 'estimate-model',
  quota_type: 0,
  model_ratio: 1,
  completion_ratio: 1,
  cache_ratio: 0.5,
  enable_groups: ['default'],
  group_ratio: { default: 1 },
}

const plans: PlanRecord[] = [
  {
    plan: {
      id: 1,
      title: 'Lite',
      subtitle: 'For individual developers',
      price_amount: 9.9,
      currency: 'USD',
      duration_unit: 'month',
      duration_value: 1,
      quota_reset_period: 'monthly',
      enabled: true,
      sort_order: 1,
      allow_balance_pay: true,
      allow_wallet_overflow: true,
      max_purchase_per_user: 0,
      total_amount: 5_000_000,
    },
  },
  {
    plan: {
      id: 2,
      title: 'Professional plan with a deliberately long title',
      price_amount: 29,
      currency: 'USD',
      duration_unit: 'month',
      duration_value: 1,
      quota_reset_period: 'never',
      enabled: true,
      sort_order: 2,
      allow_balance_pay: true,
      allow_wallet_overflow: true,
      max_purchase_per_user: 0,
      total_amount: 0,
    },
  },
]

async function renderPricingLayout(
  records: PlanRecord[],
  isAuthenticated = false
) {
  const i18n = createInstance()
  await i18n.use(initReactI18next).init({
    lng: 'en',
    fallbackLng: false,
    resources: { en: { translation: {} } },
    returnNull: false,
  })

  const TestPage = () => (
    <I18nextProvider i18n={i18n}>
      <PricingLayout
        plans={records}
        sidebar={<aside>Filter sidebar</aside>}
        isAuthenticated={isAuthenticated}
        searchInput=''
        onSearchChange={() => undefined}
        onClearSearch={() => undefined}
      >
        <div>Model list</div>
      </PricingLayout>
    </I18nextProvider>
  )

  const rootRoute = createRootRoute()
  const routes = [
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/pricing',
      component: TestPage,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/wallet',
      component: () => null,
    }),
    createRoute({
      getParentRoute: () => rootRoute,
      path: '/sign-in',
      component: () => null,
    }),
  ]
  const router = createRouter({
    routeTree: rootRoute.addChildren(routes),
    history: createMemoryHistory({ initialEntries: ['/pricing'] }),
  })

  await router.load()
  return renderToStaticMarkup(createElement(RouterProvider, { router }))
}

async function renderEstimate(model: PricingModel) {
  const i18n = createInstance()
  await i18n.use(initReactI18next).init({
    lng: 'en',
    resources: { en: { translation: {} } },
    fallbackLng: false,
  })
  return renderToStaticMarkup(
    <I18nextProvider i18n={i18n}>
      <SubscriptionPlanEstimate
        plan={plans[0].plan}
        models={[model]}
        quotaPerUnit={500_000}
        subscriptionDisplayModels={JSON.stringify([model.model_name])}
      />
    </I18nextProvider>
  )
}

describe('pricing layout', () => {
  test('replaces the model marketing header with the search field', async () => {
    const markup = await renderPricingLayout([])

    assert.doesNotMatch(markup, /<h1/)
    assert.doesNotMatch(markup, /Model Square/)
    assert.doesNotMatch(markup, /This site currently has/)
    assert.match(markup, /aria-label="Search models"/)
    assert.doesNotMatch(markup, /data-subscription-plan-showcase/)
    assert.match(markup, /data-account-recharge-link="true"/)
    assert.match(
      markup,
      /href="https:\/\/api\.dpccgaming\.xyz\/guardian\/services"/
    )
  })

  test('puts all configured plans after filters and models in the side column', async () => {
    const markup = await renderPricingLayout(plans)
    const showcasePosition = markup.indexOf(
      'data-subscription-plan-showcase="true"'
    )
    const titlePosition = markup.indexOf('pricing-subscription-plans-title')
    const accountRechargePosition = markup.indexOf(
      'data-account-recharge-link="true"'
    )
    const searchPosition = markup.indexOf('aria-label="Search models"')

    assert.ok(showcasePosition >= 0)
    assert.ok(accountRechargePosition > searchPosition)
    assert.ok(accountRechargePosition < titlePosition)
    assert.ok(searchPosition < markup.indexOf('Filter sidebar'))
    assert.ok(markup.indexOf('Filter sidebar') < markup.indexOf('Model list'))
    assert.ok(markup.indexOf('Model list') < showcasePosition)
    assert.match(markup, /data-subscription-plan-id="1"/)
    assert.match(markup, /data-subscription-plan-id="2"/)
    assert.match(markup, />Lite</)
    assert.match(markup, /Professional plan with a deliberately long title/)
    assert.match(markup, /¥9\.90/)
    assert.doesNotMatch(markup, /\$9\.90/)
    assert.match(markup, /href="\/sign-in\?redirect=%2Fwallet"/)
    assert.match(markup, />Subscribe Now</)
    assert.doesNotMatch(markup, /cache hits per sample/)
    assert.match(markup, /data-subscription-plan-card="unified"/)
    assert.doesNotMatch(markup, /data-subscription-plan-carousel/)
  })

  test('links authenticated subscribers directly to the wallet', async () => {
    const markup = await renderPricingLayout(plans, true)

    assert.match(markup, /href="\/wallet"/)
    assert.doesNotMatch(markup, /href="\/sign-in\?redirect=%2Fwallet"/)
  })

  test('keeps token estimates off the primary cards and opens them in place', async () => {
    const markup = await renderPricingLayout(plans)
    assert.doesNotMatch(
      markup,
      /data-subscription-(?:total-budget|token-estimates|estimate-model)/
    )
    assert.match(markup, /Monthly quota/)
    assert.match(markup, /Unlimited Quota/)
    assert.match(markup, /aria-haspopup="dialog"/)
    assert.match(markup, />Usage estimates</)
    assert.doesNotMatch(markup, /href="[^"]*estimate=/)
    assert.doesNotMatch(markup, /lucide-crown|text-warning|bg-warning/)
  })

  test('shows the total validity quota and configured model estimate in the usage panel', async () => {
    const markup = await renderEstimate(estimateModel)

    assert.match(markup, /data-subscription-total-budget="10"/)
    assert.match(markup, /data-subscription-reset-count="1"/)
    assert.match(markup, /data-subscription-estimate-model="estimate-model"/)
    assert.match(markup, /data-subscription-token-estimates="true"/)
  })

  test('renders estimated token count for expression-billed models', async () => {
    const exprModel: PricingModel = {
      ...estimateModel,
      model_name: 'expr-model',
      billing_mode: 'tiered_expr',
      billing_expr:
        '(param("service_tier") == "priority" ? 2 : 1) * tier("standard", p * 3 + cr * 0.3 + c * 15)',
    }
    const markup = await renderEstimate(exprModel)

    assert.match(markup, /data-subscription-estimate-model="expr-model"/)
    assert.doesNotMatch(markup, /Not available/)
    assert.match(markup, /tokens/)
  })
})
