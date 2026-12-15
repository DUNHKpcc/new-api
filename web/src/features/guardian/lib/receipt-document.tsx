import type { TFunction } from 'i18next'
import { renderToStaticMarkup } from 'react-dom/server'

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
import { PccAgentLogo } from '@/features/desktop-authorization/pcc-agent-logo'

import { GUARDIAN_QQ_GROUPS } from '../constants'
import type { GuardianReceipt } from '../types'
import { collectionLabel } from './offsite'
import { formatCny } from './price'

// A5 landscape: screen preview scales the document; printing retains physical dimensions.
const receiptStyle = `
@page { size: A5 landscape; margin: 0; }
* { box-sizing: border-box; }
html { font-size: calc(100vw / 49.6063); color: #24211d; background: white; }
body {
  margin: 0; min-height: 70vw; padding: 1.8rem 2.25rem 1.5rem;
  display: flex; flex-direction: column;
  font: .875rem/1.45 Arial, "PingFang SC", "Microsoft YaHei", sans-serif;
  font-variant-numeric: tabular-nums;
}
header, footer, .brand { display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
header { border-bottom: .13rem solid #28241f; padding-bottom: 1rem; }
.brand { gap: .65rem; font: bold 1.45rem Georgia, serif; white-space: nowrap; }
.brand img { width: 2.8rem; height: 2.8rem; }
.number { text-align: right; overflow-wrap: anywhere; }
h1 { margin: 0 0 .25rem; font-size: 1.45rem; line-height: 1.2; }
code { color: #635e56; font: .78rem Menlo, monospace; }
dl { display: grid; grid-template-columns: 1.15fr 1fr; gap: .85rem 2rem; margin: 1.25rem 0; }
dt, th { font-size: .75rem; color: #696259; }
dd { margin: .2rem 0 0; overflow-wrap: anywhere; }
table { width: 100%; border-collapse: collapse; table-layout: fixed; }
th, td { padding: .65rem .8rem; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
th { background: #f5f2ec; border-block: 1px solid #ded9d0; }
td { border-bottom: 1px solid #e7e2da; }
th:last-child, td:last-child { text-align: right; width: 13rem; }
.total td { border: 0; padding-top: 1rem; vertical-align: middle; font-weight: bold; }
.total td:last-child { font-size: 1.55rem; color: #b8431b; }
tr, footer, p { break-inside: avoid; }
p { margin: .5rem .8rem; text-align: right; }
footer { margin-top: auto; padding-top: 1rem; color: #635e56; font-size: .75rem; }
.footer-content { display: flex; align-items: end; justify-content: space-between; gap: 1.5rem; width: 100%; border-top: 1px solid #ded9d0; padding-top: .85rem; }
.groups { text-align: right; flex-shrink: 0; line-height: 1.7; }
.groups strong { display: block; color: #24211d; }
.groups span + span { border-left: 1px solid #cdc6bc; margin-left: .65rem; padding-left: .65rem; }
@media print {
  html { font-size: 16px; print-color-adjust: exact; }
  body { width: 210mm; min-height: 147mm; }
}
`

export function buildReceiptDocument(props: {
  data: GuardianReceipt
  locale: string | undefined
  t: TFunction
  billingPeriod: string
}) {
  const { data, locale, t } = props
  let refundLabel = t('Refunded')
  if (data.refund_state === 'marked') {
    refundLabel = t('Refund marked, transfer not verified')
  }
  if (data.refund_state === 'processing') refundLabel = t('Refund processing')
  return `<!doctype html>${renderToStaticMarkup(
    <html lang={locale}>
      <head>
        <meta charSet='utf-8' />
        <title>{data.number}</title>
        <style>{receiptStyle}</style>
      </head>
      <body>
        <header>
          <div className='brand'>
            <PccAgentLogo />
            Claude-Guardian
          </div>
          <div className='number'>
            <h1>
              {data.order_kind === 'renewal'
                ? t('Renewal payment receipt')
                : t('Payment receipt')}
            </h1>
            <code>{data.number}</code>
          </div>
        </header>
        <dl>
          <div>
            <dt>{t('Order number')}</dt>
            <dd>{data.trade_no}</dd>
          </div>
          <div>
            <dt>{t('Payment method')}</dt>
            <dd>
              {data.payment_method.startsWith('external_') && (
                <>{t('Offsite payment confirmed by staff')} · </>
              )}
              {collectionLabel(data.payment_method, t)}
            </dd>
          </div>
          <div>
            <dt>{t('Paid at')}</dt>
            <dd>{new Date(data.paid_at * 1000).toLocaleString(locale)}</dd>
          </div>
          <div>
            <dt>{t('Receipt created at')}</dt>
            <dd>{new Date(data.created_at * 1000).toLocaleString(locale)}</dd>
          </div>
        </dl>
        <table>
          <thead>
            <tr>
              <th scope='col'>{t('Service')}</th>
              <th scope='col'>{t('Amount')} · CNY</th>
            </tr>
          </thead>
          <tbody>
            {data.line_items && data.line_items.length > 0 ? (
              data.line_items.map((item) => (
                <tr
                  key={`${item.label}-${item.resource_ref ?? ''}-${item.billing_period ?? ''}-${item.amount_cents}`}
                >
                  <td>
                    {item.label}
                    {item.resource_ref && ` (${item.resource_ref})`}
                    {item.billing_period === 'monthly' &&
                      ` · ${t('Monthly payment')}`}
                    {item.billing_period === 'quarterly' &&
                      ` · ${t('Quarterly')}`}
                    {item.billing_period === 'yearly' && ` · ${t('Yearly')}`}
                  </td>
                  <td>{formatCny(item.amount_cents, locale)}</td>
                </tr>
              ))
            ) : (
              <>
                <tr>
                  <td>
                    {data.service_title}
                    {props.billingPeriod && ` · ${props.billingPeriod}`}
                  </td>
                  <td>
                    {formatCny(
                      data.amount_cents -
                        data.max_cents -
                        data.ultra_cents -
                        (data.pro_cents ?? 0) -
                        (data.ip_option_price_cents ?? 0),
                      locale
                    )}
                  </td>
                </tr>
                {(data.ip_option_price_cents ?? 0) > 0 && (
                  <tr>
                    <td>
                      {t('IP add-ons')} · {data.ip_option_name}
                      {data.ip_billing_period === 'monthly' && (
                        <> · {t('Monthly payment')}</>
                      )}
                      {data.ip_billing_period === 'quarterly' && (
                        <> · {t('Quarterly')}</>
                      )}
                      {data.ip_billing_period === 'yearly' && (
                        <> · {t('Yearly')}</>
                      )}
                    </td>
                    <td>
                      {formatCny(data.ip_option_price_cents ?? 0, locale)}
                    </td>
                  </tr>
                )}
                {data.max_cents > 0 && (
                  <tr>
                    <td>{t('Claude MAX subscription')}</td>
                    <td>{formatCny(data.max_cents, locale)}</td>
                  </tr>
                )}
                {(data.pro_cents ?? 0) > 0 && (
                  <tr>
                    <td>{t('Claude Pro subscription')}</td>
                    <td>{formatCny(data.pro_cents ?? 0, locale)}</td>
                  </tr>
                )}
                {data.ultra_cents > 0 && (
                  <tr>
                    <td>{t('Claude Ultra subscription')}</td>
                    <td>{formatCny(data.ultra_cents, locale)}</td>
                  </tr>
                )}
              </>
            )}
            <tr className='total'>
              <td>{t('Total paid')} · CNY</td>
              <td>{formatCny(data.amount_cents, locale)}</td>
            </tr>
          </tbody>
        </table>
        {data.refund_state && (
          <p>
            {refundLabel} ·{' '}
            {data.refund_cents === null
              ? t('Refund details not recorded')
              : formatCny(data.refund_cents, locale)}
            {data.refunded_at > 0 &&
              ` · ${new Date(data.refunded_at * 1000).toLocaleString(locale)}`}
          </p>
        )}
        <footer>
          <div className='footer-content'>
            <span>
              {t('This receipt records your payment and is not a tax invoice.')}
            </span>
            <div className='groups'>
              <strong>QQ {t('Connect to us')}</strong>
              <span>
                {t('Group 1')} {GUARDIAN_QQ_GROUPS.first}
              </span>
              <span>
                {t('Group 2')} {GUARDIAN_QQ_GROUPS.second}
              </span>
            </div>
          </div>
        </footer>
      </body>
    </html>
  )}`
}
