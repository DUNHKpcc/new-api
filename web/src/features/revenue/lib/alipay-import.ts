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
import type { ExternalRevenueMutation } from '../types'
import { decimalAmountToMinor, sumMinorAmounts } from './analytics'

export type AlipayBillParseErrorCode =
  | 'empty_file'
  | 'unsupported_binary'
  | 'invalid_format'
  | 'missing_columns'

export class AlipayBillParseError extends Error {
  readonly code: AlipayBillParseErrorCode

  constructor(code: AlipayBillParseErrorCode, message: string) {
    super(message)
    this.name = 'AlipayBillParseError'
    this.code = code
  }
}

export type AlipaySkippedReason =
  | 'status'
  | 'amount'
  | 'time'
  | 'duplicate_in_file'

export interface AlipayParsedRow {
  rowNumber: number
  orderNo: string
  alipayTradeNo: string
  productName: string
  counterparty: string
  status: string
  amountMinor: string
  occurredAt: number
  occurredAtRaw: string
  note: string
  payload: ExternalRevenueMutation
}

export interface AlipaySkippedSummary {
  status: number
  amount: number
  time: number
  duplicateInFile: number
}

export interface AlipayBillParseResult {
  account: string
  dateRange: string
  totalDataRows: number
  readyRows: AlipayParsedRow[]
  totalAmountMinor: string
  skipped: AlipaySkippedSummary
}

const VALID_SUCCESS_STATUSES = new Set(['成功', '交易成功'])
const CHINA_TZ_OFFSET_MS = 8 * 3600 * 1000
const MIN_TIMESTAMP = 946684800

function normalizeCell(value: string): string {
  return value.replaceAll('\u00a0', ' ').trim()
}

function normalizeHeader(value: string): string {
  return normalizeCell(value).replaceAll('（', '(').replaceAll('）', ')')
}

function isBinaryOfficeFile(bytes: Uint8Array): boolean {
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  ) {
    return true
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0xd0 &&
    bytes[1] === 0xcf &&
    bytes[2] === 0x11 &&
    bytes[3] === 0xe0 &&
    bytes[4] === 0xa1 &&
    bytes[5] === 0xb1 &&
    bytes[6] === 0x1a &&
    bytes[7] === 0xe1
  ) {
    return true
  }
  return false
}

export function decodeAlipayBillBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer)
  if (bytes.length === 0) {
    throw new AlipayBillParseError('empty_file', 'File is empty')
  }
  if (isBinaryOfficeFile(bytes)) {
    throw new AlipayBillParseError(
      'unsupported_binary',
      'Binary .xlsx/.xls files are not supported; upload the official Alipay XML (.xls) or CSV export'
    )
  }

  let text = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
  if (text.includes('\ufffd')) {
    text = new TextDecoder('gb18030', { fatal: false }).decode(bytes)
  }
  return text.replace(/^\ufeff/, '')
}

function getSpreadsheetAttribute(
  element: Element,
  name: string
): string | null {
  return (
    element.getAttribute(`ss:${name}`) ??
    element.getAttributeNS(
      'urn:schemas-microsoft-com:office:spreadsheet',
      name
    ) ??
    element.getAttribute(name)
  )
}

function directChildrenByLocalName(
  parent: Element,
  localName: string
): Element[] {
  const result: Element[] = []
  for (let i = 0; i < parent.children.length; i += 1) {
    const child = parent.children[i]
    if (child.localName === localName || child.tagName === localName) {
      result.push(child)
    }
  }
  return result
}

function parseSpreadsheetXmlRows(xmlText: string): string[][] {
  if (typeof DOMParser === 'undefined') {
    throw new AlipayBillParseError(
      'invalid_format',
      'XML parser is unavailable in this environment'
    )
  }
  const doc = new DOMParser().parseFromString(xmlText, 'text/xml')
  if (doc.querySelector('parsererror')) {
    throw new AlipayBillParseError('invalid_format', 'Invalid Alipay XML file')
  }

  const root = doc.documentElement
  if (!root || root.localName !== 'Workbook') {
    throw new AlipayBillParseError(
      'invalid_format',
      'Not an Alipay SpreadsheetML workbook'
    )
  }

  const worksheets = directChildrenByLocalName(root, 'Worksheet')
  if (worksheets.length === 0) {
    throw new AlipayBillParseError(
      'invalid_format',
      'No worksheet found in workbook'
    )
  }

  const rows: string[][] = []
  for (const worksheet of worksheets) {
    const tables = directChildrenByLocalName(worksheet, 'Table')
    for (const table of tables) {
      const rowElements = directChildrenByLocalName(table, 'Row')
      for (const rowEl of rowElements) {
        const cells = directChildrenByLocalName(rowEl, 'Cell')
        const rowValues: string[] = []
        let colIndex = 0
        for (const cell of cells) {
          const explicitIndex = getSpreadsheetAttribute(cell, 'Index')
          if (explicitIndex) {
            const parsedIndex = Number.parseInt(explicitIndex, 10)
            if (Number.isFinite(parsedIndex) && parsedIndex > 0) {
              colIndex = parsedIndex - 1
            }
          }
          while (rowValues.length < colIndex) {
            rowValues.push('')
          }
          const dataNodes = directChildrenByLocalName(cell, 'Data')
          const cellText =
            dataNodes.length > 0
              ? (dataNodes[0].textContent ?? '')
              : (cell.textContent ?? '')
          rowValues.push(normalizeCell(cellText))
          colIndex += 1
        }
        rows.push(rowValues)
      }
    }
  }
  return rows
}

function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = []
  let currentRow: string[] = []
  let currentCell = ''
  let inQuotes = false

  for (let i = 0; i < csvText.length; i += 1) {
    const char = csvText[i]
    if (inQuotes) {
      if (char === '"') {
        if (csvText[i + 1] === '"') {
          currentCell += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        currentCell += char
      }
      continue
    }

    if (char === '"') {
      inQuotes = true
      continue
    }
    if (char === ',') {
      currentRow.push(normalizeCell(currentCell))
      currentCell = ''
      continue
    }
    if (char === '\r' || char === '\n') {
      if (char === '\r' && csvText[i + 1] === '\n') {
        i += 1
      }
      currentRow.push(normalizeCell(currentCell))
      rows.push(currentRow)
      currentRow = []
      currentCell = ''
      continue
    }
    currentCell += char
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(normalizeCell(currentCell))
    rows.push(currentRow)
  }
  return rows
}

function parseAlipayDateTime(value: string): number | null {
  const normalized = normalizeCell(value)
  if (!normalized) return null

  const match =
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})[ T](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?$/.exec(
      normalized
    )
  if (!match) return null

  const year = Number.parseInt(match[1], 10)
  const month = Number.parseInt(match[2], 10)
  const day = Number.parseInt(match[3], 10)
  const hour = Number.parseInt(match[4], 10)
  const minute = Number.parseInt(match[5], 10)
  const second = match[6] ? Number.parseInt(match[6], 10) : 0

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null
  }

  const utcMs = Date.UTC(year, month - 1, day, hour, minute, second)
  const check = new Date(utcMs)
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null
  }

  const timestamp = Math.floor((utcMs - CHINA_TZ_OFFSET_MS) / 1000)
  if (timestamp < MIN_TIMESTAMP) return null
  return timestamp
}

function parseAlipayAmountMinor(value: string): string | null {
  const cleaned = normalizeCell(value).replaceAll(',', '')
  if (!cleaned) return null
  return decimalAmountToMinor(cleaned)
}

function formatCounterparty(name: string, account: string): string {
  if (name && account) return `${name} (${account})`
  return name || account
}

function buildAlipayNote(fields: {
  productName: string
  paymentMemo: string
  counterparty: string
  alipayTradeNo: string
  orderNo: string
}): string {
  const parts: string[] = []
  if (fields.productName) parts.push(fields.productName)
  if (fields.paymentMemo) parts.push(fields.paymentMemo)
  if (fields.counterparty) parts.push(fields.counterparty)
  if (fields.alipayTradeNo && fields.alipayTradeNo !== fields.orderNo) {
    parts.push(`支付宝交易号: ${fields.alipayTradeNo}`)
  }
  return parts.join(' · ').slice(0, 500)
}

function extractMetadata(
  rows: string[][],
  headerIndex: number
): { account: string; dateRange: string } {
  let account = ''
  let dateRange = ''
  for (let i = 0; i < headerIndex; i += 1) {
    const first = normalizeCell(rows[i]?.[0] ?? '')
    if (first.startsWith('#账号：') || first.startsWith('#账号:')) {
      account = first.replace(/^#账号[：:]/, '').trim()
    } else if (
      first.startsWith('#查询起始日期：') ||
      first.startsWith('#查询起始日期:')
    ) {
      dateRange = first
        .replace(/^#/, '')
        .replace(/查询终止日期[：:]/, ' ~ ')
        .replace(/^查询起始日期[：:]/, '')
        .trim()
    }
  }
  return { account, dateRange }
}

function findHeaderRowIndex(rows: string[][]): number {
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i]
    if (!row || row.length < 3) continue
    const first = normalizeCell(row[0] ?? '')
    if (first.startsWith('#')) continue

    const normalized = new Set(row.map(normalizeHeader))
    if (normalized.has('交易状态') && normalized.has('订单金额(元)')) {
      return i
    }
  }
  return -1
}

export function parseAlipayBillText(rawText: string): AlipayBillParseResult {
  const text = rawText.replace(/^\ufeff/, '').trim()
  if (!text) {
    throw new AlipayBillParseError('empty_file', 'File is empty')
  }

  const isXml =
    text.startsWith('<?xml') ||
    text.startsWith('<Workbook') ||
    text.includes('<Workbook')
  const rawRows = isXml ? parseSpreadsheetXmlRows(text) : parseCsvRows(text)
  const headerIndex = findHeaderRowIndex(rawRows)
  if (headerIndex < 0) {
    throw new AlipayBillParseError(
      'missing_columns',
      'Could not find Alipay bill headers (交易状态, 订单金额(元))'
    )
  }

  const headers = rawRows[headerIndex].map(normalizeHeader)
  const columnIndex = (name: string): number => headers.indexOf(name)

  const statusIdx = columnIndex('交易状态')
  const amountIdx = columnIndex('订单金额(元)')
  const merchantOrderIdx = columnIndex('商户订单号')
  const tradeNoIdx = columnIndex('支付宝交易号')
  const paidTimeIdx = columnIndex('支付时间')
  const createdTimeIdx = columnIndex('创建时间')
  const productIdx = columnIndex('商品名称')
  const accountIdx = columnIndex('对方账户')
  const nameIdx = columnIndex('对方名称')
  const memoIdx = columnIndex('付款备注')

  if (
    statusIdx < 0 ||
    amountIdx < 0 ||
    (merchantOrderIdx < 0 && tradeNoIdx < 0) ||
    (paidTimeIdx < 0 && createdTimeIdx < 0)
  ) {
    throw new AlipayBillParseError(
      'missing_columns',
      'Missing required Alipay bill columns'
    )
  }

  const cellAt = (row: string[], idx: number): string =>
    idx >= 0 && idx < row.length ? normalizeCell(row[idx] ?? '') : ''

  const metadata = extractMetadata(rawRows, headerIndex)
  const readyRows: AlipayParsedRow[] = []
  const seenOrderNos = new Set<string>()
  const skipped: AlipaySkippedSummary = {
    status: 0,
    amount: 0,
    time: 0,
    duplicateInFile: 0,
  }
  let totalDataRows = 0

  for (let i = headerIndex + 1; i < rawRows.length; i += 1) {
    const row = rawRows[i]
    if (!row || row.every((cell) => normalizeCell(cell) === '')) continue
    const first = normalizeCell(row[0] ?? '')
    if (first.startsWith('#') || first.startsWith('-')) continue

    totalDataRows += 1
    const status = cellAt(row, statusIdx)
    if (!VALID_SUCCESS_STATUSES.has(status)) {
      skipped.status += 1
      continue
    }

    const amountMinor = parseAlipayAmountMinor(cellAt(row, amountIdx))
    if (!amountMinor) {
      skipped.amount += 1
      continue
    }

    const paidRaw = cellAt(row, paidTimeIdx)
    const createdRaw = cellAt(row, createdTimeIdx)
    const occurredAtRaw = paidRaw || createdRaw
    const occurredAt = parseAlipayDateTime(occurredAtRaw)
    if (!occurredAt) {
      skipped.time += 1
      continue
    }

    const merchantOrderNo = cellAt(row, merchantOrderIdx)
    const alipayTradeNo = cellAt(row, tradeNoIdx)
    const orderNo = (merchantOrderNo || alipayTradeNo).slice(0, 128)
    if (orderNo) {
      if (seenOrderNos.has(orderNo)) {
        skipped.duplicateInFile += 1
        continue
      }
      seenOrderNos.add(orderNo)
    }

    const productName = cellAt(row, productIdx)
    const paymentMemo = cellAt(row, memoIdx)
    const counterparty = formatCounterparty(
      cellAt(row, nameIdx),
      cellAt(row, accountIdx)
    )
    const note = buildAlipayNote({
      productName,
      paymentMemo,
      counterparty,
      alipayTradeNo,
      orderNo,
    })

    readyRows.push({
      rowNumber: i + 1,
      orderNo,
      alipayTradeNo,
      productName,
      counterparty,
      status,
      amountMinor,
      occurredAt,
      occurredAtRaw,
      note,
      payload: {
        source: 'alipay',
        source_label: '',
        external_order_no: orderNo,
        amount_minor: amountMinor,
        currency: 'CNY',
        occurred_at: occurredAt,
        note,
      },
    })
  }

  const totalAmountMinor = sumMinorAmounts(
    readyRows.map((row) => row.amountMinor)
  )

  return {
    account: metadata.account,
    dateRange: metadata.dateRange,
    totalDataRows,
    readyRows,
    totalAmountMinor,
    skipped,
  }
}
