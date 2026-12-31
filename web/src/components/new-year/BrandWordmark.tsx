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
import { useEffect, useRef } from 'react'

import { useNewYearStage } from './new-year'

type BrandWordmarkProps = {
  children: string
  brand?: string
}

export function BrandWordmark({
  children,
  brand = children,
}: BrandWordmarkProps) {
  const active = useNewYearStage()
  const canvas = useRef<HTMLCanvasElement>(null)
  const start = children.indexOf(brand)
  useEffect(() => {
    const element = canvas.current
    if (!element || !active || start < 0) return
    let disposed = false
    // Keep the original text visible if the canvas or optional chunk is unavailable.
    void import('./foil')
      .then(({ paintFoil }) => {
        if (!disposed) paintFoil(element, brand)
      })
      .catch(() => element.removeAttribute('data-ready'))
    return () => {
      disposed = true
    }
  }, [active, brand, start])
  if (!active || start < 0 || !brand) return children

  return (
    <>
      {children.slice(0, start)}
      <span className='relative inline-block whitespace-nowrap'>
        <canvas
          key={brand}
          ref={canvas}
          aria-hidden='true'
          className='peer pointer-events-none absolute top-1/2 left-0 h-[1.25em] w-full -translate-y-1/2 select-none print:hidden forced-colors:hidden'
        />
        <span className='peer-data-[ready]:text-transparent print:text-current! forced-colors:text-current!'>
          {brand}
        </span>
      </span>
      {children.slice(start + brand.length)}
    </>
  )
}
