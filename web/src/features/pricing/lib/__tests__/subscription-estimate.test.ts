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

import type { PricingModel } from '../../types'
import {
  estimateSubscriptionTokens,
  getSubscriptionResetCount,
  getSubscriptionTotalBudgetUsd,
  isSubscriptionEstimatableModel,
  parseSubscriptionDisplayModels,
  resolveSubscriptionDisplayModels,
  serializeSubscriptionDisplayModels,
} from '../subscription-estimate'

const dailyTeamPlan = {
  total_amount: 250_000_000,
  duration_unit: 'month' as const,
  duration_value: 1,
  quota_reset_period: 'daily' as const,
}

const cachedTokenModel: PricingModel = {
  id: 1,
  model_name: 'cached-model',
  quota_type: 0,
  model_ratio: 0.625,
  completion_ratio: 8,
  cache_ratio: 0.1,
  enable_groups: ['default'],
  group_ratio: { default: 1 },
}

describe('subscription token estimates', () => {
  test('multiplies a daily monthly plan by thirty reset periods', () => {
    assert.equal(getSubscriptionResetCount(dailyTeamPlan), 30)
    assert.equal(getSubscriptionTotalBudgetUsd(dailyTeamPlan, 500_000), 15_000)
  })

  test('uses input, output, and cache-hit prices for the token estimate', () => {
    const result = estimateSubscriptionTokens(
      dailyTeamPlan,
      cachedTokenModel,
      500_000
    )

    assert.equal(result.reason, 'ok')
    assert.equal(result.tokens, 4_671_587_405)
  })

  test('normalizes configured display models to three unique names', () => {
    const parsed = parseSubscriptionDisplayModels(
      JSON.stringify(['gpt-5', 'gpt-5', 42, 'claude', 'gemini', 'extra'])
    )

    assert.deepEqual(parsed, ['gpt-5', 'claude', 'gemini'])
    assert.equal(
      serializeSubscriptionDisplayModels(['gpt-5', 'gpt-5', 'claude']),
      '["gpt-5","claude"]'
    )
  })

  test('falls back to the first three token-priced models when unset', () => {
    const models = [
      { ...cachedTokenModel, model_name: 'request-model', quota_type: 1 },
      { ...cachedTokenModel, model_name: 'first-model' },
      { ...cachedTokenModel, model_name: 'second-model' },
      { ...cachedTokenModel, model_name: 'third-model' },
      { ...cachedTokenModel, model_name: 'fourth-model' },
    ]

    assert.deepEqual(
      resolveSubscriptionDisplayModels('', models).map((entry) => entry.name),
      ['first-model', 'second-model', 'third-model']
    )
  })

  test('does not convert per-request plans or unlimited plans to token counts', () => {
    const requestResult = estimateSubscriptionTokens(
      dailyTeamPlan,
      { ...cachedTokenModel, quota_type: 1 },
      500_000
    )
    const unlimitedResult = estimateSubscriptionTokens(
      { ...dailyTeamPlan, total_amount: 0 },
      cachedTokenModel,
      500_000
    )

    assert.equal(requestResult.reason, 'request')
    assert.equal(unlimitedResult.reason, 'unlimited')
  })

  test('evaluates tiered billing expressions with cache read prices', () => {
    const tieredModel: PricingModel = {
      ...cachedTokenModel,
      model_name: 'gpt-6-astra',
      billing_mode: 'tiered_expr',
      billing_expr:
        'len <= 272000 ? tier("standard", p * 10 + c * 50 + cr * 1 + cc * 12.5) : tier("long_context", p * 20 + c * 75 + cr * 2 + cc * 25)',
    }

    const result = estimateSubscriptionTokens(
      dailyTeamPlan,
      tieredModel,
      500_000
    )

    // sample: p=10, cr=990, c=4000 -> cost = (10*10 + 990*1 + 4000*50)/1e6 = 0.20109 USD
    // tokens = floor((15000 / 0.20109) * 5000 * 2.5) = 932_418_320
    assert.equal(result.reason, 'ok')
    assert.equal(result.tokens, 932_418_320)
  })

  test('evaluates direct expressions, reversed multiplication, and expressions without cr', () => {
    const reversedCrModel: PricingModel = {
      ...cachedTokenModel,
      model_name: 'direct-expr',
      billing_mode: 'tiered_expr',
      billing_expr: '0.3 * cr + 3 * p + 15 * c',
    }
    const noCrModel: PricingModel = {
      ...cachedTokenModel,
      model_name: 'no-cr-expr',
      billing_mode: 'tiered_expr',
      billing_expr: 'tier("standard", p * 2 + c * 8)',
    }

    const reversedResult = estimateSubscriptionTokens(
      dailyTeamPlan,
      reversedCrModel,
      500_000
    )
    const noCrResult = estimateSubscriptionTokens(
      dailyTeamPlan,
      noCrModel,
      500_000
    )

    // reversedCr: (10*3 + 990*0.3 + 4000*15)/1e6 = 0.060327
    assert.equal(reversedResult.reason, 'ok')
    assert.equal(
      reversedResult.tokens,
      Math.floor((15_000 / 0.060327) * 12_500)
    )

    // noCr: cached tokens bill at p rate -> (1000*2 + 4000*8)/1e6 = 0.034
    assert.equal(noCrResult.reason, 'ok')
    assert.equal(noCrResult.tokens, Math.floor((15_000 / 0.034) * 12_500))
  })

  test('evaluates time-dependent and request-rule expressions using current pricing and base request', () => {
    const timedAndRuleModel: PricingModel = {
      ...cachedTokenModel,
      model_name: 'timed-rule-model',
      quota_type: 1, // tiered_expr must take precedence over legacy quota_type
      billing_mode: 'tiered_expr',
      billing_expr:
        '(param("service_tier") == "priority" ? 2 : 1) * (hour("UTC") < 8 ? tier("off_peak", p * 1 + cr * 0.1 + c * 5) : tier("peak", p * 2 + cr * 0.2 + c * 10))',
    }

    const offPeak = estimateSubscriptionTokens(
      dailyTeamPlan,
      timedAndRuleModel,
      500_000,
      undefined,
      new Date('2026-11-30T03:00:00Z')
    )
    const peak = estimateSubscriptionTokens(
      dailyTeamPlan,
      timedAndRuleModel,
      500_000,
      undefined,
      new Date('2026-11-30T12:00:00Z')
    )

    assert.equal(offPeak.reason, 'ok')
    assert.equal(peak.reason, 'ok')
    assert.ok(offPeak.tokens !== null && peak.tokens !== null)
    assert.equal(Math.floor(offPeak.tokens / 2), peak.tokens)
  })

  test('classifies fixed-price, free, and task-usage expressions accurately', () => {
    const fixedModel: PricingModel = {
      ...cachedTokenModel,
      model_name: 'fixed-expr',
      billing_mode: 'tiered_expr',
      billing_expr: 'tier("fixed", fixed(0.05))',
    }
    const freeModel: PricingModel = {
      ...cachedTokenModel,
      model_name: 'free-expr',
      billing_mode: 'tiered_expr',
      billing_expr: 'tier("free", p * 0 + c * 0)',
    }
    const taskModel: PricingModel = {
      ...cachedTokenModel,
      model_name: 'video-task',
      billing_mode: 'tiered_expr',
      billing_expr: 'u("seconds") * 0.4',
      billing_usage_schema: { seconds: { type: 'number', unit: 'second' } },
    }

    assert.equal(
      estimateSubscriptionTokens(dailyTeamPlan, fixedModel, 500_000).reason,
      'request'
    )
    assert.equal(
      estimateSubscriptionTokens(dailyTeamPlan, freeModel, 500_000).reason,
      'free'
    )
    assert.equal(
      estimateSubscriptionTokens(dailyTeamPlan, taskModel, 500_000).reason,
      'dynamic'
    )
    assert.equal(isSubscriptionEstimatableModel(fixedModel), false)
    assert.equal(isSubscriptionEstimatableModel(taskModel), false)
    assert.equal(isSubscriptionEstimatableModel(freeModel), true)
  })

  test('includes expression-billed token models in default display fallback and skips task/fixed models', () => {
    const models: PricingModel[] = [
      {
        ...cachedTokenModel,
        model_name: 'video-task',
        billing_mode: 'tiered_expr',
        billing_expr: 'u("seconds") * 0.4',
        billing_usage_schema: { seconds: { type: 'number', unit: 'second' } },
      },
      {
        ...cachedTokenModel,
        model_name: 'fixed-expr',
        billing_mode: 'tiered_expr',
        billing_expr: 'tier("fixed", fixed(0.05))',
      },
      {
        ...cachedTokenModel,
        model_name: 'expr-token-model',
        quota_type: 1,
        billing_mode: 'tiered_expr',
        billing_expr: 'p * 3 + c * 15 + cr * 0.3',
      },
      { ...cachedTokenModel, model_name: 'ratio-model' },
    ]

    assert.deepEqual(
      resolveSubscriptionDisplayModels('', models).map((entry) => entry.name),
      ['expr-token-model', 'ratio-model']
    )
  })
})
