import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import type { Plugin } from 'vite'

function sourceLink() {
  const repo = (process.env.SG_SOURCE_REPOSITORY || 'https://github.com/Moe-Sakura/frontend').replace(/\/$/, '')
  if (!/^https:\/\//.test(repo)) { throw new Error('Expected an HTTPS source repository') }
  let revision = process.env.CF_PAGES_COMMIT_SHA || process.env.GITHUB_SHA
  if (!revision) {
    try { revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() }
    catch { return repo }
  }
  return /^[a-f\d]{40}$/i.test(revision) ? `${repo}/tree/${revision}` : repo
}

// 预览可能包含尚未发布的改动。仅打包显式提供的源码归档。
export function sourceNotice(): Plugin {
  const archive = process.env.SG_SOURCE_ARCHIVE
  const notices = ['NOTICE', 'LICENSE-MIT', 'LICENSE'].map(file => readFileSync(file, 'utf8')).join('\n')
  return {
    name: 'searchgal-source',
    config(_, { command }) {
      const bundled = command === 'build' && archive
      return { define: {
        'import.meta.env.SG_SOURCE_URL': JSON.stringify(bundled ? '/assets/source.tar.gz' : sourceLink()),
      } }
    },
    configureServer(server) {
      server.middlewares.use('/assets/licenses.txt', (_, response) => {
        response.setHeader('Content-Type', 'text/plain; charset=utf-8')
        response.end(notices)
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'assets/licenses.txt', source: notices })
      if (archive) { this.emitFile({ type: 'asset', fileName: 'assets/source.tar.gz', source: readFileSync(archive) }) }
    },
  }
}
