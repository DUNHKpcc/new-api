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
  appHeaderLayoutClasses,
  getAuthenticatedTopNavLinks,
} from '../app-header-layout'
import {
  isPublicNavLinkActive,
  publicHeaderLayoutClasses,
} from '../public-header-layout'

function tokens(classes: string) {
  return classes.split(' ')
}

describe('authenticated app header layout', () => {
  test('uses the shared header height with the topbar surface and accent line', () => {
    const root = tokens(appHeaderLayoutClasses.root)

    assert.ok(
      root.includes('h-[var(--app-header-height,3.75rem)]'),
      'keeps the shared app header height token'
    )
    assert.ok(root.includes('border-b'))
    assert.ok(
      root.includes('bg-(--app-topbar-surface)'),
      'surface comes from the --app-topbar-surface token so presets and dark mode re-theme it'
    )
    assert.ok(
      root.includes('app-topbar-accent'),
      'mounts the gradient accent hairline along the bottom edge'
    )
    assert.ok(root.includes('backdrop-blur-xl'))
    assert.ok(tokens(appHeaderLayoutClasses.bar).includes('mx-auto'))
    assert.ok(tokens(appHeaderLayoutClasses.bar).includes('max-w-7xl'))
    assert.ok(tokens(appHeaderLayoutClasses.bar).includes('px-4'))
    assert.ok(tokens(appHeaderLayoutClasses.bar).includes('md:px-6'))
    assert.ok(tokens(appHeaderLayoutClasses.bar).includes('h-full'))
    assert.ok(tokens(appHeaderLayoutClasses.sidebarTrigger).includes('size-10'))
    assert.ok(tokens(appHeaderLayoutClasses.brand.mark).includes('size-9'))
    assert.ok(tokens(appHeaderLayoutClasses.brand.name).includes('text-xl'))
    assert.ok(tokens(appHeaderLayoutClasses.search).includes('size-10'))
    assert.equal(
      tokens(appHeaderLayoutClasses.brand.link).includes('px-2'),
      false
    )
  })

  test('frames the brand mark as a sharp wireframe tile', () => {
    const mark = tokens(appHeaderLayoutClasses.brand.mark)
    const name = tokens(appHeaderLayoutClasses.brand.name)

    assert.ok(mark.includes('ring-1'))
    assert.ok(mark.includes('rounded-sm'))
    assert.ok(name.includes('tracking-tight'))
    assert.ok(name.includes('[font-family:var(--font-serif)]'))
  })

  test('keeps enlarged utilities stable without forcing the search width', () => {
    const actions = tokens(appHeaderLayoutClasses.actions)
    const utilities = tokens(appHeaderLayoutClasses.utilities)

    assert.ok(actions.includes('min-w-0'))
    assert.ok(!actions.includes('ms-auto'))
    assert.ok(utilities.includes('shrink-0'))
    assert.ok(utilities.includes('[&>button]:size-10'))
    assert.ok(utilities.includes('[&>button]:rounded-sm'))
    assert.ok(utilities.includes('[&_[data-slot=avatar]]:size-7'))
    assert.equal(
      appHeaderLayoutClasses.search.includes('[&_button]:size-10'),
      false
    )
  })

  test('matches the public header three-column alignment', () => {
    const bar = tokens(appHeaderLayoutClasses.bar)
    const left = tokens(appHeaderLayoutClasses.left)
    const nav = tokens(appHeaderLayoutClasses.nav)
    const actions = tokens(appHeaderLayoutClasses.actions)

    assert.ok(bar.includes('grid'))
    assert.ok(
      bar.includes('grid-cols-[minmax(0,1fr)_auto_minmax(max-content,1fr)]')
    )
    assert.ok(bar.includes('items-center'))
    assert.ok(left.includes('col-start-1'))
    assert.ok(left.includes('row-start-1'))
    assert.ok(nav.includes('col-start-2'))
    assert.ok(nav.includes('row-start-1'))
    assert.ok(nav.includes('justify-self-center'))
    assert.ok(actions.includes('col-start-3'))
    assert.ok(actions.includes('row-start-1'))
    assert.ok(actions.includes('justify-self-end'))
    assert.ok(nav.includes('flex'))
    assert.ok(!nav.includes('hidden'))
  })

  test('renders the active nav item with a full-bleed bottom bar', () => {
    const link = tokens(appHeaderLayoutClasses.topNav.link)
    const active = tokens(appHeaderLayoutClasses.topNav.linkActive)

    assert.ok(tokens(appHeaderLayoutClasses.topNav.desktop).includes('h-full'))
    assert.ok(
      tokens(appHeaderLayoutClasses.topNav.desktop).includes('items-center'),
      'centers the compact Comic Ops navigation inside the shared header height'
    )
    assert.ok(tokens(appHeaderLayoutClasses.topNav.desktop).includes('xl:flex'))
    assert.ok(
      tokens(appHeaderLayoutClasses.topNav.compact).includes('xl:hidden')
    )
    assert.ok(link.includes('h-full'))
    assert.ok(link.includes('px-3.5'))
    assert.ok(link.includes('text-[0.8125rem]'))
    assert.ok(
      link.includes('after:inset-x-0'),
      'indicator spans the full link width instead of a centered dash'
    )
    assert.ok(link.includes('after:scale-x-0'))
    assert.ok(link.includes('after:bg-primary'))
    assert.ok(active.includes('after:scale-x-100'))
    assert.ok(
      active.includes('dark:after:shadow-[0_0_8px_var(--primary)]'),
      'active bar glows primary in dark mode'
    )
    assert.ok(
      link.includes('motion-reduce:after:transition-none'),
      'respects reduced motion for the indicator animation'
    )
  })

  test('keeps Console active across authenticated sidebar routes', () => {
    const links = getAuthenticatedTopNavLinks([
      { title: 'Home', href: '/' },
      { title: 'Console', href: '/dashboard' },
      { title: 'Pricing', href: '/pricing' },
    ])
    const consoleLink = links.find((link) => link.href === '/dashboard')
    const homeLink = links.find((link) => link.href === '/')

    assert.ok(consoleLink)
    assert.ok(homeLink)
    assert.equal(isPublicNavLinkActive('/keys', consoleLink), true)
    assert.equal(isPublicNavLinkActive('/wallet', consoleLink), true)
    assert.equal(isPublicNavLinkActive('/channels', consoleLink), true)
    assert.equal(isPublicNavLinkActive('/keys', homeLink), false)
  })

  test('keeps console nav links visually identical to the public header', () => {
    assert.equal(
      appHeaderLayoutClasses.topNav.link,
      publicHeaderLayoutClasses.desktopLink
    )
    assert.equal(
      appHeaderLayoutClasses.topNav.linkActive,
      publicHeaderLayoutClasses.desktopLinkActive
    )
  })
})
