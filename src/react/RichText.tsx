import { Link } from '@cloudflare/kumo/components/link'
import { createElement, useMemo } from 'react'
import type { ReactNode } from 'react'

const allowedTags = new Set(['a', 'blockquote', 'br', 'code', 'del', 'em', 'span', 'strong', 'u'])

function renderChildren(parent: ParentNode): ReactNode[] {
  return Array.from(parent.childNodes, (node, index) => {
    if (node.nodeType === Node.TEXT_NODE) { return node.textContent }
    if (!(node instanceof HTMLElement)) { return null }
    const tag = node.tagName.toLowerCase()
    const children = renderChildren(node)
    if (!allowedTags.has(tag)) { return createElement('span', { key: index }, children) }
    const className = node.className || undefined
    if (tag === 'br') { return createElement('br', { key: index }) }
    if (tag === 'a') {
      const href = node.getAttribute('href')
      if (!href || !/^https?:\/\//i.test(href)) { return createElement('span', { key: index }, children) }
      return createElement(Link, { key: index, variant: 'plain', className, href, target: '_blank', rel: 'noopener noreferrer' }, children)
    }
    return createElement(tag, { key: index, className }, children)
  })
}

export function RichText({ html, className }: { html: string; className?: string }) {
  const content = useMemo(() => renderChildren(new DOMParser().parseFromString(html, 'text/html').body), [html])
  return <div className={className}>{content}</div>
}
