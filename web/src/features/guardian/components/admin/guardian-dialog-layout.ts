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
// The shared Dialog wraps its body in a scroll container. On wide screens,
// constrain that wrapper so the two sections can scroll independently.
export const guardianDialogLayout = {
  contentClassName:
    'sm:max-w-xl lg:max-h-[min(86dvh,56rem)] lg:max-w-[60rem] lg:overflow-hidden lg:[&>div:has(section)]:grid lg:[&>div:has(section)]:overflow-hidden',
  headerClassName: 'pr-6',
  titleClassName: 'min-w-0 text-lg wrap-anywhere',
  bodyClassName: 'grid min-h-0 grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-8',
}
export const guardianDialogLeft =
  'min-w-0 space-y-4 wrap-anywhere lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:p-1'
export const guardianDialogRight =
  'min-w-0 space-y-4 wrap-anywhere lg:min-h-0 lg:overflow-y-auto lg:overscroll-contain lg:border-l lg:py-1 lg:pr-1 lg:pl-8'
