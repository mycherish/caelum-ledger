export interface RedirectLocation {
  pathname: string
  search: string
  hash: string
}

/**
 * GitHub Pages 项目站点没有 SPA rewrite：直接访问 /caelum-ledger/record 会返回 404.html。
 * 404.html 会把原路径编码到 /caelum-ledger/?/record；这里在创建 Router 前还原为真实路径。
 */
export function decodeGitHubPagesRedirect(location: RedirectLocation): string | null {
  if (!location.search.startsWith('?/')) return null

  const decoded = location.search
    .slice(1)
    .split('&')
    .map(part => part.replace(/~and~/g, '&'))
    .join('?')

  const basePath = location.pathname.endsWith('/')
    ? location.pathname.slice(0, -1)
    : location.pathname

  return `${basePath}${decoded}${location.hash}`
}
