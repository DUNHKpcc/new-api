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
import type { ColumnDef, PaginationState } from '@tanstack/react-table'
import { AlertTriangle, FileSpreadsheet, Upload } from 'lucide-react'
import { useRef, useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  DataTablePagination,
  StaticDataTable,
  useDataTable,
} from '@/components/data-table'
import { Dialog } from '@/components/dialog'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Spinner } from '@/components/ui/spinner'
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatMinorCurrency, formatTimestampToDate } from '@/lib/format'

import { importExternalRevenue } from '../api'
import {
  AlipayBillParseError,
  decodeAlipayBillBuffer,
  parseAlipayBillText,
  type AlipayBillParseResult,
  type AlipayParsedRow,
} from '../lib/alipay-import'
import { sumMinorAmounts } from '../lib/analytics'

type AlipayImportDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  onImported: () => void
}

const DEFAULT_PAGE_SIZE = 10
const IMPORT_BATCH_SIZE = 1000
const EMPTY_ROWS: AlipayParsedRow[] = []
const EMPTY_COLUMNS: ColumnDef<AlipayParsedRow, unknown>[] = []

function parseErrorMessage(
  error: unknown,
  translate: (key: string) => string
): string {
  if (error instanceof AlipayBillParseError) {
    if (error.code === 'empty_file') {
      return translate('The selected file is empty.')
    }
    if (error.code === 'unsupported_binary') {
      return translate(
        'Binary Excel files (.xlsx/.xls) are not supported. Please upload the official Alipay XML (.xls) or CSV export.'
      )
    }
    if (error.code === 'missing_columns') {
      return translate(
        'Could not find required Alipay bill columns (transaction status, order amount, merchant order number, payment time).'
      )
    }
    return translate(
      'Unable to parse the selected file. Please check that it is an official Alipay bill export.'
    )
  }
  return translate('Failed to read the selected file.')
}

export function AlipayImportDialog(props: AlipayImportDialogProps) {
  const { t } = useTranslation()
  const inputRef = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState('')
  const [parseResult, setParseResult] = useState<AlipayBillParseResult | null>(
    null
  )
  const [parseError, setParseError] = useState('')
  const [importing, setImporting] = useState(false)
  const [selectedRowNumbers, setSelectedRowNumbers] = useState<Set<number>>(
    () => new Set()
  )
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: DEFAULT_PAGE_SIZE,
  })

  const readyRows = parseResult?.readyRows ?? EMPTY_ROWS
  const selectedRows = readyRows.filter((row) =>
    selectedRowNumbers.has(row.rowNumber)
  )
  const selectedAmountMinor = sumMinorAmounts(
    selectedRows.map((row) => row.amountMinor)
  )
  const { table } = useDataTable({
    data: readyRows,
    columns: EMPTY_COLUMNS,
    withPaginationRowModel: true,
    pagination,
    onPaginationChange: setPagination,
    columnVisibilityStorageKey: false,
    columnSizingStorageKey: false,
  })
  const pagedRows = table.getRowModel().rows.map((row) => row.original)
  const pagedSelectedCount = pagedRows.filter((row) =>
    selectedRowNumbers.has(row.rowNumber)
  ).length
  const allPageSelected =
    pagedRows.length > 0 && pagedSelectedCount === pagedRows.length
  const somePageSelected =
    pagedSelectedCount > 0 && pagedSelectedCount < pagedRows.length

  const resetState = () => {
    setFileName('')
    setParseResult(null)
    setParseError('')
    setSelectedRowNumbers(new Set())
    setPagination((previous) => ({ ...previous, pageIndex: 0 }))
    if (inputRef.current) {
      inputRef.current.value = ''
    }
  }

  const handleOpenChange = (nextOpen: boolean) => {
    if (importing) return
    if (!nextOpen) {
      resetState()
    }
    props.onOpenChange(nextOpen)
  }

  const handleFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    if (!file) return
    setFileName(file.name)
    setParseError('')
    setParseResult(null)
    setSelectedRowNumbers(new Set())
    setPagination((previous) => ({ ...previous, pageIndex: 0 }))
    try {
      const buffer = await file.arrayBuffer()
      const text = decodeAlipayBillBuffer(buffer)
      const parsed = parseAlipayBillText(text)
      setParseResult(parsed)
      setSelectedRowNumbers(
        new Set(parsed.readyRows.map((row) => row.rowNumber))
      )
    } catch (error) {
      setParseError(parseErrorMessage(error, t))
    }
  }

  const handleSelectAll = () => {
    setSelectedRowNumbers(new Set(readyRows.map((row) => row.rowNumber)))
  }

  const handleInvertSelection = () => {
    setSelectedRowNumbers(
      (previous) =>
        new Set(
          readyRows
            .filter((row) => !previous.has(row.rowNumber))
            .map((row) => row.rowNumber)
        )
    )
  }

  const handleTogglePage = (checked: boolean) => {
    setSelectedRowNumbers((previous) => {
      const next = new Set(previous)
      for (const row of pagedRows) {
        if (checked) {
          next.add(row.rowNumber)
        } else {
          next.delete(row.rowNumber)
        }
      }
      return next
    })
  }

  const handleToggleRow = (rowNumber: number, checked: boolean) => {
    setSelectedRowNumbers((previous) => {
      const next = new Set(previous)
      if (checked) {
        next.add(rowNumber)
      } else {
        next.delete(rowNumber)
      }
      return next
    })
  }

  const handleImport = async () => {
    if (selectedRows.length === 0) return
    setImporting(true)
    try {
      const items = selectedRows.map((row) => row.payload)
      let importedCount = 0
      let skippedDuplicateCount = 0
      for (let start = 0; start < items.length; start += IMPORT_BATCH_SIZE) {
        const chunk = items.slice(start, start + IMPORT_BATCH_SIZE)
        const response = await importExternalRevenue(chunk)
        importedCount += response.data?.imported_count ?? 0
        skippedDuplicateCount += response.data?.skipped_duplicate_count ?? 0
      }

      if (skippedDuplicateCount > 0) {
        toast.success(
          t(
            'Imported {{imported}} Alipay orders ({{skipped}} duplicate orders skipped)',
            {
              imported: importedCount,
              skipped: skippedDuplicateCount,
            }
          )
        )
      } else {
        toast.success(
          t('Imported {{imported}} Alipay orders', {
            imported: importedCount,
          })
        )
      }
      props.onImported()
      resetState()
      props.onOpenChange(false)
    } catch {
      // The shared API client presents server and network errors.
    } finally {
      setImporting(false)
    }
  }

  const skippedTotal = parseResult
    ? parseResult.skipped.status +
      parseResult.skipped.amount +
      parseResult.skipped.time +
      parseResult.skipped.duplicateInFile
    : 0

  return (
    <Dialog
      open={props.open}
      onOpenChange={handleOpenChange}
      showCloseButton={!importing}
      contentClassName='sm:max-w-3xl'
      bodyClassName='space-y-4'
      title={t('Import Alipay bill')}
      description={t(
        'Upload an official Alipay merchant bill (.xls XML or .csv). Only successful orders with a positive order amount are imported, and existing order numbers are skipped automatically.'
      )}
      footer={
        <>
          <Button
            type='button'
            variant='outline'
            disabled={importing}
            onClick={() => handleOpenChange(false)}
          >
            {t('Cancel')}
          </Button>
          <Button
            type='button'
            disabled={importing || selectedRows.length === 0}
            onClick={handleImport}
          >
            {importing ? <Spinner aria-hidden='true' /> : <Upload />}
            {importing
              ? t('Importing...')
              : t('Import {{count}} orders', { count: selectedRows.length })}
          </Button>
        </>
      }
    >
      <div className='border-border bg-muted/30 flex flex-col gap-3 rounded-lg border border-dashed p-4 sm:flex-row sm:items-center sm:justify-between'>
        <div className='flex min-w-0 items-center gap-3'>
          <FileSpreadsheet className='text-muted-foreground h-5 w-5 shrink-0' />
          <div className='min-w-0'>
            <p className='truncate text-sm font-medium'>
              {fileName || t('No file selected')}
            </p>
            <p className='text-muted-foreground text-xs'>
              {t('Supports official Alipay .xls (XML) and .csv bill exports')}
            </p>
          </div>
        </div>
        <div className='shrink-0'>
          <Input
            ref={inputRef}
            type='file'
            accept='.xls,.xml,.csv,text/csv,text/xml,application/xml,application/vnd.ms-excel'
            aria-label={t('Choose Alipay bill file')}
            className='sr-only'
            onChange={handleFileChange}
          />
          <Button
            type='button'
            variant='outline'
            disabled={importing}
            onClick={() => inputRef.current?.click()}
          >
            <Upload />
            {fileName ? t('Choose another file') : t('Choose file')}
          </Button>
        </div>
      </div>

      {parseError ? (
        <Alert variant='destructive'>
          <AlertTriangle aria-hidden='true' />
          <AlertTitle>{t('Failed to parse Alipay bill')}</AlertTitle>
          <AlertDescription>{parseError}</AlertDescription>
        </Alert>
      ) : null}

      {parseResult ? (
        <div className='space-y-3'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <div className='flex flex-wrap items-center gap-2'>
              <Badge variant='secondary'>
                {t('Selected: {{selected}} / {{total}}', {
                  selected: selectedRows.length,
                  total: readyRows.length,
                })}
              </Badge>
              <Badge variant='secondary'>
                {t('Selected amount: {{amount}}', {
                  amount: formatMinorCurrency(selectedAmountMinor, 'CNY'),
                })}
              </Badge>
              {skippedTotal > 0 ? (
                <Badge variant='outline'>
                  {t('Skipped: {{count}}', { count: skippedTotal })}
                </Badge>
              ) : null}
              {parseResult.account ? (
                <span className='text-muted-foreground text-xs'>
                  {parseResult.account}
                </span>
              ) : null}
              {parseResult.dateRange ? (
                <span className='text-muted-foreground text-xs'>
                  {parseResult.dateRange}
                </span>
              ) : null}
            </div>
            {readyRows.length > 0 ? (
              <div className='flex items-center gap-2'>
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  disabled={
                    importing || selectedRows.length === readyRows.length
                  }
                  onClick={handleSelectAll}
                >
                  {t('Select all')}
                </Button>
                <Button
                  type='button'
                  size='sm'
                  variant='outline'
                  disabled={importing}
                  onClick={handleInvertSelection}
                >
                  {t('Invert selection')}
                </Button>
              </div>
            ) : null}
          </div>

          {skippedTotal > 0 ? (
            <p className='text-muted-foreground text-xs'>
              {t(
                'Skipped breakdown — non-success status: {{status}}, invalid/zero amount: {{amount}}, invalid time: {{time}}, duplicate in file: {{duplicate}}',
                {
                  status: parseResult.skipped.status,
                  amount: parseResult.skipped.amount,
                  time: parseResult.skipped.time,
                  duplicate: parseResult.skipped.duplicateInFile,
                }
              )}
            </p>
          ) : null}

          {readyRows.length === 0 ? (
            <Alert>
              <AlertTriangle aria-hidden='true' />
              <AlertTitle>{t('No importable orders found')}</AlertTitle>
              <AlertDescription>
                {t(
                  'No successful orders with a positive order amount were found in this file.'
                )}
              </AlertDescription>
            </Alert>
          ) : (
            <>
              <StaticDataTable>
                <TableHeader>
                  <TableRow>
                    <TableHead className='w-10'>
                      <Checkbox
                        checked={allPageSelected}
                        indeterminate={somePageSelected}
                        disabled={importing}
                        aria-label={t('Select all rows on current page')}
                        onCheckedChange={(value) => handleTogglePage(!!value)}
                      />
                    </TableHead>
                    <TableHead>{t('External order number')}</TableHead>
                    <TableHead>{t('Amount')}</TableHead>
                    <TableHead>{t('Received time')}</TableHead>
                    <TableHead>{t('Note')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagedRows.map((row) => {
                    const checked = selectedRowNumbers.has(row.rowNumber)
                    return (
                      <TableRow
                        key={`${row.rowNumber}-${row.orderNo}`}
                        data-state={checked ? 'selected' : undefined}
                      >
                        <TableCell>
                          <Checkbox
                            checked={checked}
                            disabled={importing}
                            aria-label={`${t('Select row')} ${row.orderNo || row.rowNumber}`}
                            onCheckedChange={(value) =>
                              handleToggleRow(row.rowNumber, !!value)
                            }
                          />
                        </TableCell>
                        <TableCell className='max-w-44 truncate font-mono text-xs'>
                          {row.orderNo || '-'}
                        </TableCell>
                        <TableCell className='font-medium'>
                          {formatMinorCurrency(row.amountMinor, 'CNY')}
                        </TableCell>
                        <TableCell className='whitespace-nowrap'>
                          {formatTimestampToDate(row.occurredAt)}
                        </TableCell>
                        <TableCell className='text-muted-foreground max-w-64 truncate text-xs'>
                          {row.note || '-'}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </StaticDataTable>
              <DataTablePagination table={table} />
            </>
          )}
        </div>
      ) : null}
    </Dialog>
  )
}
