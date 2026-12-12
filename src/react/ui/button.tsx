import { Toolbar } from '@cloudflare/kumo/components/toolbar'
import type { ComponentProps } from 'react'
import { useHref, useLinkClickHandler } from 'react-router'
import type { LinkProps } from 'react-router'

type PanelLinkProps = Pick<LinkProps, 'to' | 'state'> & ComponentProps<'a'>

export function LinkButton({ to, state, ...props }: PanelLinkProps) {
  const href = useHref(to)
  const navigate = useLinkClickHandler<HTMLAnchorElement>(to, { state })
  return <Toolbar.Link shape="square" {...props} href={href} onClick={navigate} />
}
