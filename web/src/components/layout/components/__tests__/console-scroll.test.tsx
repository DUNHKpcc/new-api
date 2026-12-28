import { readFileSync } from 'node:fs'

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
import { render, screen } from '@testing-library/react'
import { assert, expect, it } from 'vitest'

import { SectionPageLayout } from '../section-page-layout'

it.each([false, true])(
  'lets touch devices scroll the document when fixedContent is %s',
  (fixed) => {
    const { container } = render(
      <div data-slot='sidebar-inset'>
        <SectionPageLayout fixedContent={fixed}>
          <SectionPageLayout.Content>Page content</SectionPageLayout.Content>
        </SectionPageLayout>
      </div>
    )
    const inset = container.firstElementChild
    assert.isNotNull(inset)
    const content = screen.getByText('Page content')
    // Apply only the responsive rules in jsdom, which does not evaluate media queries.
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(readFileSync('src/styles/index.css', 'utf8'))
    const media = [...sheet.cssRules].find(
      (rule): rule is CSSMediaRule =>
        rule instanceof CSSMediaRule &&
        rule.conditionText.includes('pointer: coarse') &&
        // Android tablets can report a fine pointer even without hover.
        rule.conditionText.includes('hover: none') &&
        rule.conditionText.includes('48rem')
    )
    assert.isDefined(media)
    const style = document.createElement('style')
    style.textContent = [...media.cssRules]
      .map((rule) => rule.cssText)
      .join(' ')
    document.head.append(style)
    try {
      expect(getComputedStyle(inset).height).toBe('auto')
      expect(getComputedStyle(content).overflow).toBe('visible')
      expect(getComputedStyle(screen.getByRole('main')).overflow).toBe(
        'visible'
      )
    } finally {
      style.remove()
    }
  }
)
