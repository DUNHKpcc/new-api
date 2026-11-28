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
import { RotateCcw, Search, X } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { cn } from '@/lib/utils'

export interface OrderFilterOption {
  value: string
  label: string
}

export interface OrderSearchFieldConfig {
  value: string
  ariaLabel: string
  options: OrderFilterOption[]
  onChange: (value: string) => void
  triggerClassName?: string
}

export interface OrderSelectFilterConfig {
  id: string
  ariaLabel: string
  value: string
  options: OrderFilterOption[]
  onChange: (value: string) => void
  triggerClassName?: string
}

export interface OrderToggleFilterConfig {
  id: string
  label: string
  pressed: boolean
  onToggle: () => void
}

export interface OrderFilterBarProps {
  searchValue: string
  onSearchValueChange: (value: string) => void
  onSearchSubmit: (trimmedKeyword: string) => void
  onSearchClear?: () => void
  searchPlaceholder: string
  searchAriaLabel?: string
  searchField?: OrderSearchFieldConfig
  selectFilters?: OrderSelectFilterConfig[]
  toggleFilters?: OrderToggleFilterConfig[]
  trailing?: ReactNode
  hasActiveFilters?: boolean
  onResetFilters?: () => void
  embedded?: boolean
  className?: string
  containerProps?: Omit<ComponentProps<'div'>, 'className' | 'children'>
}

export function OrderFilterBar(props: OrderFilterBarProps) {
  const { t } = useTranslation()
  const selectFilters = props.selectFilters ?? []
  const toggleFilters = props.toggleFilters ?? []
  const showDetailRow =
    selectFilters.length > 0 ||
    toggleFilters.length > 0 ||
    Boolean(props.hasActiveFilters && props.onResetFilters)

  return (
    <div
      data-order-filter-bar='true'
      className={cn(
        'space-y-3 border',
        props.embedded
          ? 'border-border/70 bg-muted/20 rounded-lg p-3'
          : 'bg-card rounded-xl p-3.5 sm:p-4',
        props.className
      )}
      {...props.containerProps}
    >
      <div className='flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between'>
        <form
          className='flex flex-1 flex-wrap items-center gap-2'
          onSubmit={(event) => {
            event.preventDefault()
            props.onSearchSubmit(props.searchValue.trim())
          }}
        >
          {props.searchField ? (
            <Select
              items={props.searchField.options}
              value={props.searchField.value}
              onValueChange={(value) => {
                if (!value) return
                props.searchField?.onChange(value)
              }}
            >
              <SelectTrigger
                className={cn(
                  'w-36 shrink-0',
                  props.searchField.triggerClassName
                )}
                aria-label={props.searchField.ariaLabel}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {props.searchField.options.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}

          <div className='relative min-w-56 flex-1 sm:max-w-md'>
            <Search
              className='text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2'
              aria-hidden='true'
            />
            <Input
              className='pr-8 pl-9'
              value={props.searchValue}
              onChange={(event) =>
                props.onSearchValueChange(event.currentTarget.value)
              }
              placeholder={props.searchPlaceholder}
              aria-label={props.searchAriaLabel ?? props.searchPlaceholder}
            />
            {props.searchValue ? (
              <button
                type='button'
                className='text-muted-foreground hover:text-foreground absolute top-1/2 right-2.5 -translate-y-1/2'
                onClick={() => {
                  props.onSearchValueChange('')
                  props.onSearchClear?.()
                }}
                aria-label={t('Clear search')}
              >
                <X className='size-3.5' />
              </button>
            ) : null}
          </div>

          <Button type='submit' variant='outline' size='sm'>
            {t('Search')}
          </Button>
        </form>

        {props.trailing ? (
          <div className='flex flex-wrap items-center gap-2'>
            {props.trailing}
          </div>
        ) : null}
      </div>

      {showDetailRow ? (
        <div className='border-border/60 flex flex-wrap items-center gap-2 border-t pt-3'>
          {selectFilters.map((filter) => (
            <Select
              key={filter.id}
              items={filter.options}
              value={filter.value}
              onValueChange={(value) => {
                if (value == null) return
                filter.onChange(value)
              }}
            >
              <SelectTrigger
                className={cn('w-36', filter.triggerClassName)}
                aria-label={filter.ariaLabel}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {filter.options.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ))}

          {toggleFilters.map((toggle) => (
            <Button
              key={toggle.id}
              type='button'
              size='sm'
              variant={toggle.pressed ? 'default' : 'outline'}
              aria-pressed={toggle.pressed}
              onClick={toggle.onToggle}
            >
              {toggle.label}
            </Button>
          ))}

          {props.hasActiveFilters && props.onResetFilters ? (
            <Button
              type='button'
              variant='ghost'
              size='sm'
              onClick={props.onResetFilters}
            >
              <RotateCcw className='size-3.5' />
              {t('Reset filters')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
