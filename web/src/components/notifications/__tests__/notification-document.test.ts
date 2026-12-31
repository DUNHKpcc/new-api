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
import { describe, expect, it } from 'vitest'

import {
  buildNotificationDocument,
  notificationHTMLSummary,
  notificationHTMLValidationError,
} from '../notification-document'

describe('custom notification HTML', () => {
  it.each([true, false])(
    'hides the frame scrollbar without clipping long content (interactive: %s)',
    (interactive) => {
      const { html } = buildNotificationDocument(
        '<p style="height:1200px">Update</p>',
        'News',
        interactive
      )
      const doc = new DOMParser().parseFromString(html, 'text/html')
      const styles = doc.head.textContent
      expect(styles).toMatch(/scrollbar-width:\s*none/)
      expect(styles).toContain('::-webkit-scrollbar')
      expect(styles).not.toMatch(/overflow(?:-y)?:\s*(hidden|clip)/)
    }
  )

  it('preserves the full document, CSS, fonts and images while keeping previews text-only', () => {
    const source = `<!doctype html><html lang="zh-CN"><head>
      <title>Metadata only</title><link rel="stylesheet" href="/notice.css">
      <style>@font-face{font-family:Demo;src:url(/demo.woff2)} .hero{font-family:Demo}</style>
    </head><body class="hero">
      <h2 style="font-size:22px">Sale &amp; news</h2>
      <p>正文</p><img src="data:image/png;base64,AAAA" alt="Photo">
      <a href="/guardian/orders">Orders</a>
    </body></html>`
    const doc = new DOMParser().parseFromString(
      buildNotificationDocument(source).html,
      'text/html'
    )
    expect(doc.documentElement.lang).toBe('zh-CN')
    expect(doc.body.className).toBe('hero')
    expect(doc.head.querySelector('link')?.getAttribute('href')).toBe(
      '/notice.css'
    )
    expect(doc.head.textContent).toContain('src:url(/demo.woff2)')
    expect(doc.querySelector('h2')?.style.fontSize).toBe('22px')
    expect(doc.images[0]?.getAttribute('src')).toBe(
      'data:image/png;base64,AAAA'
    )
    expect(doc.querySelector('base')?.href).toBe(
      new URL('/', document.baseURI).href
    )
    expect(doc.links[0]?.target).toBe('_blank')
    expect(doc.links[0]?.rel).toContain('noopener')
    expect(notificationHTMLSummary(source)).toBe('Sale & news 正文 Orders')
  })

  it('accepts ordinary links and embedded pictures but rejects invalid draft content', () => {
    expect(
      notificationHTMLValidationError('<img src="data:image/jpeg;base64,AAAA">')
    ).toBeUndefined()
    expect(
      notificationHTMLValidationError(
        '<h2>News</h2><a href="/pricing">See pricing</a>'
      )
    ).toBeUndefined()
    for (const source of [
      '<style>p{color:blue}</style>',
      '<img src="  ">',
      '<img src="/logo.png" onerror="bad()">',
      '<a href="javascript:bad()">Link</a>',
      '<form>Test</form>',
      '<meta http-equiv="refresh" content="0">Read',
      '图'.repeat(350000),
    ]) {
      expect(notificationHTMLValidationError(source)).toBeTruthy()
    }
  })

  it('uses the template controls only in the popup and inserts the title as text', () => {
    const html =
      '<h1 data-notification-title>Heading</h1><p>Message</p><button type="button" data-notification-action="close">Dismiss</button><button type="button" data-notification-action="read">Read</button>'
    expect(notificationHTMLValidationError(html)).toBeUndefined()
    expect(notificationHTMLSummary(html)).toBe('Heading Message')
    expect(notificationHTMLSummary(html, 'Site title')).toBe('Message')
    const doc = buildNotificationDocument(html, '<img src=x>', true)
    expect(doc.close && doc.read).toBe(true)
    expect(doc.html).toContain('&lt;img src=x&gt;')
    expect(buildNotificationDocument(html).html).not.toContain('<button')
    expect(
      notificationHTMLValidationError(
        '<button type="button" data-notification-action="read">Read</button>'
      )
    ).toBeTruthy()
    expect(
      notificationHTMLValidationError(
        '<p>Hello</p><button type="submit">submit</button>'
      )
    ).toBeTruthy()
  })

  it('keeps an image-only notification readable without printing its data URL', () => {
    expect(
      notificationHTMLSummary(
        '<img src="data:image/webp;base64,AAAA" alt="Holiday poster">'
      )
    ).toBe('Holiday poster')
    expect(
      notificationHTMLSummary('<img src="data:image/webp;base64,AAAA">')
    ).toBe('')
  })

  it('strips active content even in an unsaved preview or a value from an older server', () => {
    const html = buildNotificationDocument(`
      <base href="https://example.invalid/"><meta http-equiv="refresh" content="0;url=/">
      <link rel="preload" href="/skip"><script>bad()</script>
      <form><input name="x"></form><iframe src="/"></iframe>
      <img src="/logo.png" onerror="bad()"><a href="javascript:bad()">Read</a>
    `)
    const doc = new DOMParser().parseFromString(html.html, 'text/html')
    expect(
      doc.querySelector(
        'script,iframe,form,input,[onerror],link[rel=preload],meta[http-equiv=refresh]'
      )
    ).toBeNull()
    expect(doc.querySelector('a')?.hasAttribute('href')).toBe(false)
    expect(doc.head.querySelector('base')?.href).toBe(
      new URL('/', document.baseURI).href
    )
    expect(
      doc.head
        .querySelector('meta[http-equiv="Content-Security-Policy"]')
        ?.getAttribute('content')
    ).toContain("script-src 'none'")
    expect(doc.querySelector('img')?.getAttribute('src')).toBe('/logo.png')
  })
})
