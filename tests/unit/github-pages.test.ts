import { describe, expect, it } from 'vitest'
import { decodeGitHubPagesRedirect } from '../../src/router/github-pages'

describe('GitHub Pages redirect restoration', () => {
  it('returns null for normal URLs', () => {
    expect(decodeGitHubPagesRedirect({ pathname: '/caelum-ledger/', search: '', hash: '' })).toBeNull()
    expect(decodeGitHubPagesRedirect({ pathname: '/caelum-ledger/', search: '?id=1', hash: '' })).toBeNull()
  })

  it('restores a deep path into the project base', () => {
    expect(decodeGitHubPagesRedirect({ pathname: '/caelum-ledger/', search: '?/record', hash: '' }))
      .toBe('/caelum-ledger/record')
    expect(decodeGitHubPagesRedirect({ pathname: '/caelum-ledger', search: '?/statistics', hash: '' }))
      .toBe('/caelum-ledger/statistics')
  })

  it('restores query strings and decodes ampersands', () => {
    expect(decodeGitHubPagesRedirect({ pathname: '/caelum-ledger/', search: '?/record&id=abc~and~mode=edit', hash: '' }))
      .toBe('/caelum-ledger/record?id=abc&mode=edit')
  })

  it('keeps a trailing hash', () => {
    expect(decodeGitHubPagesRedirect({ pathname: '/caelum-ledger/', search: '?/settings', hash: '#storage' }))
      .toBe('/caelum-ledger/settings#storage')
  })

  it('handles the root redirect form without losing the base path', () => {
    expect(decodeGitHubPagesRedirect({ pathname: '/caelum-ledger/', search: '?/', hash: '' }))
      .toBe('/caelum-ledger/')
  })
})
