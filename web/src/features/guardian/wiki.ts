import { marked, type Tokens } from 'marked'

import { GUARDIAN_LINKS } from './constants'

export const WIKI_HOME = 'Home'
const WIKI_URL = 'https://github.com/Claude-Guardian/Claude-Guardian/wiki'
const WIKI_RAW_URL =
  'https://raw.githubusercontent.com/wiki/Claude-Guardian/Claude-Guardian'

export function wikiSlug(value: unknown): string | undefined {
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value === '.' ||
    value === '..' ||
    /[/\\#?]/.test(value)
  ) {
    return undefined
  }
  return value
}

export function wikiMarkdownUrl(slug: string): string {
  return `${WIKI_RAW_URL}/${encodeURIComponent(slug)}.md`
}

export function wikiPageUrl(slug: string): string {
  return `${WIKI_URL}/${encodeURIComponent(slug)}`
}

function wikiPageSlug(url: URL): string | undefined {
  if (url.hash || url.search) return
  for (const prefix of [WIKI_URL, GUARDIAN_LINKS.wiki]) {
    if (url.href === prefix || url.href === `${prefix}/`) return WIKI_HOME
    if (url.href.startsWith(`${prefix}/`)) {
      return wikiSlug(decodeURIComponent(url.href.slice(prefix.length + 1)))
    }
  }
}

export function resolveWikiLink(href: string, slug: string) {
  try {
    const url = new URL(href, wikiPageUrl(slug))
    if (url.protocol !== 'https:' && url.protocol !== 'mailto:') return
    const page = wikiPageSlug(url)
    if (page) {
      return {
        href:
          page === WIKI_HOME
            ? '/guardian/tutorial'
            : `/guardian/tutorial?article=${encodeURIComponent(page)}`,
        internal: true,
      }
    }
    return { href: url.href }
  } catch {
    return undefined
  }
}

export async function fetchWikiPage(slug: string, signal: AbortSignal) {
  const response = await fetch(wikiMarkdownUrl(slug), {
    signal,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  })
  if (!response.ok) {
    throw new Error(`GitHub Wiki responded with ${response.status}`)
  }

  const content = (await response.text())
    .replace(/^\s*<!--[^]*?-->\s*/, '')
    .trim()
  if (!content) throw new Error('GitHub Wiki page is empty')
  const title =
    /^# (.+)$/m.exec(content)?.[1]?.trim() ?? slug.replaceAll('-', ' ')
  return { slug, title, content }
}

export function wikiCatalog(content: string) {
  const pages = new Map<
    string,
    { slug: string; title: string; category: string }
  >()
  let category = ''
  for (const token of marked.lexer(content)) {
    if (token.type === 'heading') category = token.depth === 1 ? '' : token.text
    if (token.type !== 'list') continue
    marked.walkTokens([token], (item) => {
      if (item.type !== 'link') return
      try {
        const link = item as Tokens.Link
        const slug = wikiPageSlug(new URL(link.href, wikiPageUrl(WIKI_HOME)))
        if (slug && slug !== WIKI_HOME && !pages.has(slug)) {
          pages.set(slug, { slug, title: link.text, category })
        }
      } catch {
        // Malformed links are omitted from the document index.
      }
    })
  }
  return [...pages.values()]
}
