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
import DOMPurify from 'dompurify'

export const notificationHTMLByteLimit = 1024 * 1024
export const siteNotificationHTMLByteLimit = 4 * 1024 * 1024

// Check the draft for useful feedback before adding it to the settings list.
// Only the sanitized, sandboxed document is ever mounted.
const forbiddenElements = [
  'base',
  'script',
  'frame',
  'frameset',
  'iframe',
  'embed',
  'object',
  'form',
  'input',
  'textarea',
  'select',
  'template',
]

function notificationAction(button: Element) {
  if (
    button.getAttribute('type') !== 'button' ||
    button.matches('[form], [formaction], [disabled]')
  ) {
    return null
  }
  const action = button.getAttribute('data-notification-action')
  return action === 'close' || action === 'read' ? action : null
}

export function notificationHTMLValidationError(source: string) {
  if (new TextEncoder().encode(source).length > notificationHTMLByteLimit) {
    return 'HTML must not exceed 1 MiB.'
  }
  const doc = new DOMParser().parseFromString(source, 'text/html')
  const unsupported =
    'Remove scripts, event handlers, forms, embedded pages and redirects.'
  if (doc.querySelector(forbiddenElements.join(','))) return unsupported
  for (const el of doc.querySelectorAll('*')) {
    if (el.localName === 'button' && !notificationAction(el)) {
      return 'Use only the close and mark-as-read buttons from the template.'
    }
    for (const { name, value } of el.attributes) {
      if (
        name.startsWith('on') ||
        name === 'srcdoc' ||
        (name === 'http-equiv' && value.toLowerCase() !== 'content-type')
      ) {
        return unsupported
      }
      if ((name !== 'href' && name !== 'src') || !value.trim()) continue
      if (
        el.localName === 'img' &&
        name === 'src' &&
        /^data:image\//i.test(value.trim())
      ) {
        continue
      }
      const invalidURL =
        'Use site paths or web URLs for resources. Only images can use a data URL in src.'
      let protocol: string
      try {
        protocol = new URL(value, document.baseURI).protocol
      } catch {
        return invalidURL
      }
      if (protocol === 'https:' || protocol === 'http:') continue
      if (
        el.localName === 'a' &&
        name === 'href' &&
        (protocol === 'mailto:' || protocol === 'tel:')
      ) {
        continue
      }
      return invalidURL
    }
  }
  for (const element of doc.body.querySelectorAll(
    'style, title, noscript, button'
  )) {
    element.remove()
  }
  if (
    !doc.body.textContent?.trim() &&
    ![...doc.images].some((img) => img.getAttribute('src')?.trim())
  ) {
    return 'Enter text or insert an image.'
  }
}

// A full document can place its CSS in <head> or on <body>. Keep it out of
// the host DOM, including while composing an unsaved notice.
export function buildNotificationDocument(
  source: string,
  title?: string,
  interactive = false
) {
  const result = { html: '', close: false, read: false }
  if (typeof document === 'undefined' || !source.trim()) return result
  const root = DOMPurify.sanitize(source, {
    WHOLE_DOCUMENT: true,
    RETURN_DOM: true,
    USE_PROFILES: { html: true },
    ADD_TAGS: ['style', 'link'],
    FORBID_TAGS: [...forbiddenElements, 'meta', 'noscript'],
    FORBID_ATTR: ['srcdoc', 'autofocus', 'ping', 'formaction', 'accesskey'],
  })
  if (!(root instanceof Element)) return result
  const head = root.querySelector('head')
  if (!head) return result
  const body = root.querySelector('body')
  if (title?.trim()) {
    for (const heading of root.querySelectorAll(
      ':is(h1,h2,h3,p,span)[data-notification-title]'
    )) {
      // The history list already renders the title above the HTML.
      if (interactive) heading.textContent = title.trim()
      else heading.remove()
    }
  }
  for (const button of root.querySelectorAll('button')) {
    const action = notificationAction(button)
    // In the notification history the surrounding list already supplies actions.
    if (!interactive || !action || result[action] || !body?.contains(button)) {
      button.remove()
      continue
    }
    result[action] = true
  }

  for (const link of root.querySelectorAll('link')) {
    if (link.rel.toLowerCase() !== 'stylesheet') link.remove()
  }
  for (const link of root.querySelectorAll('a[href], area[href]')) {
    link.setAttribute('target', '_blank')
    link.setAttribute('rel', 'noopener noreferrer')
  }

  const policy = document.createElement('meta')
  policy.httpEquiv = 'Content-Security-Policy'
  policy.content = [
    "default-src 'none'",
    "script-src 'none'",
    "form-action 'none'",
    "base-uri 'self'",
    "style-src 'self' 'unsafe-inline' https:",
    "img-src 'self' https: data:",
    "font-src 'self' https: data:",
  ].join('; ')
  const referrer = document.createElement('meta')
  referrer.name = 'referrer'
  referrer.content = 'no-referrer'
  const base = document.createElement('base')
  // Relative asset URLs must resolve identically in admin, Guardian and main.
  base.href = new URL('/', document.baseURI).href
  const style = document.createElement('style')
  style.textContent = `
    html, body { scrollbar-width: none; }
    html::-webkit-scrollbar, body::-webkit-scrollbar { display: none; }
    :where(html) { font: 14px/1.6 system-ui, sans-serif; color: #202020; overflow-wrap: anywhere; }
    :where(body) { margin: 0; display: flow-root; }
    :where(img) { height: auto; }
    :where(img, picture, table, body) { max-width: 100%; box-sizing: border-box; }
    :where(pre) { white-space: pre-wrap; }
  `
  head.prepend(policy, referrer, base, style)
  result.html = `<!doctype html>${root.outerHTML}`
  return result
}

// Extract visible prose without exposing CSS, embedded image URLs or tags in
// the table, compact floating preview, or accessible names.
export function notificationHTMLSummary(
  source: string,
  title?: string
): string {
  if (typeof document === 'undefined') return ''
  const body = DOMPurify.sanitize(source, {
    RETURN_DOM: true,
    FORBID_TAGS: ['style', 'script', 'title', 'template', 'noscript'],
  })
  if (!(body instanceof Element)) return ''
  for (const button of body.querySelectorAll('button')) button.remove()
  if (title?.trim()) {
    for (const heading of body.querySelectorAll('[data-notification-title]')) {
      heading.remove()
    }
  }
  for (const node of body.querySelectorAll(
    'br,p,div,li,td,section,h1,h2,h3,h4,h5,h6'
  )) {
    node.after(' ')
  }
  const text = body.textContent?.replaceAll(/\s+/g, ' ').trim()
  return text || body.querySelector('img')?.alt || ''
}
