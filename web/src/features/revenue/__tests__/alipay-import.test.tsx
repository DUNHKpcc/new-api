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
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { createInstance } from 'i18next'
import { I18nextProvider, initReactI18next } from 'react-i18next'
import { afterEach, describe, expect, test, vi } from 'vitest'

import { api } from '@/lib/api'

import { AlipayImportDialog } from '../components/alipay-import-dialog'
import {
  AlipayBillParseError,
  decodeAlipayBillBuffer,
  parseAlipayBillText,
} from '../lib/alipay-import'

afterEach(cleanup)

const SAMPLE_ALIPAY_XML = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="卖出交易1">
    <Table>
      <Row><Cell><Data ss:Type="String">#账号：15160701051[20888226592182180156]</Data></Cell></Row>
      <Row><Cell><Data ss:Type="String">#查询起始日期：2026-11-01 00:00:00查询终止日期：2026-11-24 22:59:51</Data></Cell></Row>
      <Row>
        <Cell><Data ss:Type="String">序号</Data></Cell>
        <Cell><Data ss:Type="String">创建时间</Data></Cell>
        <Cell><Data ss:Type="String">支付时间</Data></Cell>
        <Cell><Data ss:Type="String">商品名称</Data></Cell>
        <Cell><Data ss:Type="String">商户订单号</Data></Cell>
        <Cell><Data ss:Type="String">支付宝交易号</Data></Cell>
        <Cell><Data ss:Type="String">对方账户</Data></Cell>
        <Cell><Data ss:Type="String">对方名称</Data></Cell>
        <Cell><Data ss:Type="String">订单金额(元)</Data></Cell>
        <Cell><Data ss:Type="String">退款金额(元)</Data></Cell>
        <Cell><Data ss:Type="String">服务费(元)</Data></Cell>
        <Cell><Data ss:Type="String">交易状态</Data></Cell>
        <Cell><Data ss:Type="String">商家实收(元)</Data></Cell>
        <Cell><Data ss:Type="String">付款备注</Data></Cell>
      </Row>
      <Row>
        <Cell><Data ss:Type="String">1</Data></Cell>
        <Cell><Data ss:Type="String">2026-11-24 16:34:07</Data></Cell>
        <Cell><Data ss:Type="String">2026-11-24 16:34:11</Data></Cell>
        <Cell><Data ss:Type="String">收钱码收款</Data></Cell>
        <Cell><Data ss:Type="String">47955092464242037741930</Data></Cell>
        <Cell><Data ss:Type="String">2026112423001441931451808948</Data></Cell>
        <Cell><Data ss:Type="String">155******94</Data></Cell>
        <Cell><Data ss:Type="String">**然</Data></Cell>
        <Cell><Data ss:Type="String">169.00</Data></Cell>
        <Cell><Data ss:Type="String">0.00</Data></Cell>
        <Cell><Data ss:Type="String">0.00</Data></Cell>
        <Cell><Data ss:Type="String">成功</Data></Cell>
        <Cell><Data ss:Type="String">169.00</Data></Cell>
        <Cell><Data ss:Type="String"> </Data></Cell>
      </Row>
      <Row>
        <Cell><Data ss:Type="String">2</Data></Cell>
        <Cell><Data ss:Type="String">2026-11-17 20:11:24</Data></Cell>
        <Cell><Data ss:Type="String">2026-11-17 20:11:30</Data></Cell>
        <Cell><Data ss:Type="String">收钱码收款</Data></Cell>
        <Cell><Data ss:Type="String">47949174836912952846453</Data></Cell>
        <Cell><Data ss:Type="String">2026111723001446451439247816</Data></Cell>
        <Cell><Data ss:Type="String">185******96</Data></Cell>
        <Cell><Data ss:Type="String">*哲</Data></Cell>
        <Cell><Data ss:Type="String">3400.00</Data></Cell>
        <Cell><Data ss:Type="String">0.00</Data></Cell>
        <Cell><Data ss:Type="String">0.00</Data></Cell>
        <Cell><Data ss:Type="String">成功</Data></Cell>
        <Cell><Data ss:Type="String">3400.00</Data></Cell>
        <Cell><Data ss:Type="String">qq触手可及m6+ultra月费</Data></Cell>
      </Row>
      <Row>
        <Cell><Data ss:Type="String">3</Data></Cell>
        <Cell><Data ss:Type="String">2026-11-16 10:00:00</Data></Cell>
        <Cell><Data ss:Type="String"> </Data></Cell>
        <Cell><Data ss:Type="String">已关闭订单</Data></Cell>
        <Cell><Data ss:Type="String">47940000000000000000001</Data></Cell>
        <Cell><Data ss:Type="String">2026111623000000000000000001</Data></Cell>
        <Cell><Data ss:Type="String">138******00</Data></Cell>
        <Cell><Data ss:Type="String">*明</Data></Cell>
        <Cell><Data ss:Type="String">50.00</Data></Cell>
        <Cell><Data ss:Type="String">0.00</Data></Cell>
        <Cell><Data ss:Type="String">0.00</Data></Cell>
        <Cell><Data ss:Type="String">交易关闭</Data></Cell>
        <Cell><Data ss:Type="String">0.00</Data></Cell>
        <Cell><Data ss:Type="String"> </Data></Cell>
      </Row>
      <Row>
        <Cell><Data ss:Type="String">#导出时间：2026-11-24 22:59:51</Data></Cell>
      </Row>
    </Table>
  </Worksheet>
</Workbook>`

describe('alipay bill import', () => {
  test('parses Alipay SpreadsheetML XML using merchant order number and order amount', () => {
    const result = parseAlipayBillText(SAMPLE_ALIPAY_XML)

    expect(result.account).toBe('15160701051[20888226592182180156]')
    expect(result.dateRange).toBe('2026-11-01 00:00:00 ~ 2026-11-24 22:59:51')
    expect(result.totalDataRows).toBe(3)
    expect(result.readyRows).toHaveLength(2)
    expect(result.skipped).toEqual({
      status: 1,
      amount: 0,
      time: 0,
      duplicateInFile: 0,
    })
    expect(result.totalAmountMinor).toBe('356900')

    const first = result.readyRows[0]
    expect(first.orderNo).toBe('47955092464242037741930')
    expect(first.amountMinor).toBe('16900')
    expect(first.occurredAt).toBe(
      Math.floor(Date.parse('2026-11-24T16:34:11+08:00') / 1000)
    )
    expect(first.payload).toEqual({
      source: 'alipay',
      source_label: '',
      external_order_no: '47955092464242037741930',
      amount_minor: '16900',
      currency: 'CNY',
      occurred_at: first.occurredAt,
      note: '收钱码收款 · **然 (155******94) · 支付宝交易号: 2026112423001441931451808948',
    })

    const second = result.readyRows[1]
    expect(second.amountMinor).toBe('340000')
    expect(second.note).toContain('qq触手可及m6+ultra月费')
  })

  test('supports sparse ss:Index cells, CSV bills, and rejects binary Excel files', () => {
    const sparseXml = `<?xml version="1.0" encoding="UTF-8"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Worksheet ss:Name="Sheet1">
    <Table>
      <Row>
        <Cell><Data ss:Type="String">创建时间</Data></Cell>
        <Cell><Data ss:Type="String">商户订单号</Data></Cell>
        <Cell><Data ss:Type="String">订单金额(元)</Data></Cell>
        <Cell><Data ss:Type="String">交易状态</Data></Cell>
        <Cell><Data ss:Type="String">付款备注</Data></Cell>
      </Row>
      <Row>
        <Cell><Data ss:Type="String">2026-11-24 10:00:00</Data></Cell>
        <Cell><Data ss:Type="String">ORD-1</Data></Cell>
        <Cell><Data ss:Type="String">1,234.50</Data></Cell>
        <Cell><Data ss:Type="String">成功</Data></Cell>
        <Cell ss:Index="5"><Data ss:Type="String">VIP</Data></Cell>
      </Row>
      <Row>
        <Cell><Data ss:Type="String">2026-11-24 10:05:00</Data></Cell>
        <Cell><Data ss:Type="String">ORD-1</Data></Cell>
        <Cell><Data ss:Type="String">10.00</Data></Cell>
        <Cell><Data ss:Type="String">成功</Data></Cell>
      </Row>
    </Table>
  </Worksheet>
</Workbook>`

    const sparseResult = parseAlipayBillText(sparseXml)
    expect(sparseResult.readyRows).toHaveLength(1)
    expect(sparseResult.readyRows[0].amountMinor).toBe('123450')
    expect(sparseResult.readyRows[0].note).toBe('VIP')
    expect(sparseResult.skipped.duplicateInFile).toBe(1)

    const csvText = [
      '#账号：test',
      '创建时间,支付时间,商品名称,商户订单号,支付宝交易号,订单金额(元),交易状态',
      '2026-11-01 08:00:00,2026-11-01 08:00:05,会员充值,M-001\t,Z-001,99.00,交易成功',
      '2026-11-01 09:00:00,2026-11-01 09:00:05,零元单,M-002,Z-002,0.00,成功',
    ].join('\n')
    const csvResult = parseAlipayBillText(csvText)
    expect(csvResult.readyRows).toHaveLength(1)
    expect(csvResult.readyRows[0].orderNo).toBe('M-001')
    expect(csvResult.skipped.amount).toBe(1)

    const xlsxBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00])
      .buffer
    expect(() => decodeAlipayBillBuffer(xlsxBytes)).toThrowError(
      AlipayBillParseError
    )
  })

  test('previews parsed rows in the dialog and submits batch import', async () => {
    const i18n = createInstance()
    await i18n
      .use(initReactI18next)
      .init({ lng: 'en', resources: { en: { translation: {} } } })

    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        success: true,
        data: { imported_count: 2, skipped_duplicate_count: 0 },
      },
    } as Awaited<ReturnType<typeof api.post>>)

    const onImported = vi.fn()
    const onOpenChange = vi.fn()

    render(
      <I18nextProvider i18n={i18n}>
        <AlipayImportDialog
          open
          onOpenChange={onOpenChange}
          onImported={onImported}
        />
      </I18nextProvider>
    )

    const fileInput = screen.getByLabelText('Choose Alipay bill file')
    const fileBytes = new TextEncoder().encode(SAMPLE_ALIPAY_XML)
    const file = new File([fileBytes], 'alipay_bill.xls', {
      type: 'application/vnd.ms-excel',
    })
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => fileBytes.buffer,
    })

    fireEvent.change(fileInput, { target: { files: [file] } })

    await waitFor(() => {
      expect(screen.getByText('Selected: 2 / 2')).toBeInTheDocument()
    })
    expect(screen.getByText('47955092464242037741930')).toBeInTheDocument()
    expect(screen.getByText('Skipped: 1')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Import 2 orders' }))

    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledTimes(1)
    })
    expect(postSpy.mock.calls[0]?.[0]).toBe(
      '/api/admin/external-revenue/import'
    )
    expect(onImported).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  test('supports row selection, select all, and invert selection across paginated orders', async () => {
    const i18n = createInstance()
    await i18n
      .use(initReactI18next)
      .init({ lng: 'en', resources: { en: { translation: {} } } })

    const postSpy = vi.spyOn(api, 'post').mockResolvedValue({
      data: {
        success: true,
        data: { imported_count: 1, skipped_duplicate_count: 0 },
      },
    } as Awaited<ReturnType<typeof api.post>>)

    const csvRows = [
      '创建时间,支付时间,商品名称,商户订单号,支付宝交易号,订单金额(元),交易状态',
      ...Array.from({ length: 12 }, (_, idx) => {
        const num = String(idx + 1).padStart(2, '0')
        return `2026-11-24 10:${num}:00,2026-11-24 10:${num}:05,商品${num},ORD-${num},TRADE-${num},10.00,成功`
      }),
    ].join('\n')

    render(
      <I18nextProvider i18n={i18n}>
        <AlipayImportDialog
          open
          onOpenChange={() => undefined}
          onImported={() => undefined}
        />
      </I18nextProvider>
    )

    const fileInput = screen.getByLabelText('Choose Alipay bill file')
    const fileBytes = new TextEncoder().encode(csvRows)
    const file = new File([fileBytes], 'alipay_12.csv', { type: 'text/csv' })
    Object.defineProperty(file, 'arrayBuffer', {
      value: async () => fileBytes.buffer,
    })

    fireEvent.change(fileInput, { target: { files: [file] } })

    await waitFor(() => {
      expect(screen.getByText('Selected: 12 / 12')).toBeInTheDocument()
    })
    expect(screen.getByText('ORD-01')).toBeInTheDocument()
    expect(screen.getByText('ORD-10')).toBeInTheDocument()
    expect(screen.queryByText('ORD-11')).not.toBeInTheDocument()

    // Uncheck ORD-01 -> 11 / 12 selected
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select row ORD-01' }))
    expect(screen.getByText('Selected: 11 / 12')).toBeInTheDocument()

    // Invert selection -> only ORD-01 is selected (1 / 12)
    fireEvent.click(screen.getByRole('button', { name: 'Invert selection' }))
    expect(screen.getByText('Selected: 1 / 12')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Import 1 orders' })
    ).toBeInTheDocument()

    // Select all -> 12 / 12 selected
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }))
    expect(screen.getByText('Selected: 12 / 12')).toBeInTheDocument()

    // Navigate to page 2 and toggle current page off -> 10 / 12 selected
    fireEvent.click(screen.getByRole('button', { name: 'Go to next page' }))
    await waitFor(() => {
      expect(screen.getByText('ORD-11')).toBeInTheDocument()
    })
    expect(screen.getByText('ORD-12')).toBeInTheDocument()
    expect(screen.queryByText('ORD-01')).not.toBeInTheDocument()

    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Select all rows on current page' })
    )
    expect(screen.getByText('Selected: 10 / 12')).toBeInTheDocument()

    // Invert selection -> only ORD-11 and ORD-12 are selected (2 / 12)
    fireEvent.click(screen.getByRole('button', { name: 'Invert selection' }))
    expect(screen.getByText('Selected: 2 / 12')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Import 2 orders' }))
    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledTimes(1)
    })
    const body = postSpy.mock.calls[0]?.[1] as {
      items: Array<{ external_order_no: string }>
    }
    expect(body.items.map((item) => item.external_order_no)).toEqual([
      'ORD-11',
      'ORD-12',
    ])
  })
})
