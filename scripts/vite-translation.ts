import { Readable } from 'node:stream'
import { loadEnv } from 'vite'
import type { Plugin } from 'vite'
import { onRequest } from '../functions/api/translate.ts'

export function devTranslation(): Plugin {
  return {
    name: 'searchgal-dev-translation',
    apply: 'serve',
    configureServer(server) {
      const { CHOOSEC_API_KEY } = loadEnv(server.config.mode, server.config.envDir, 'CHOOSEC_API_KEY')
      server.middlewares.use((incoming, outgoing, next) => {
        if (incoming.url?.split('?', 1)[0] !== '/api/translate') {
          next()
          return
        }

        void (async () => {
          const headers = new Headers()
          for (const [name, value] of Object.entries(incoming.headers)) {
            if (typeof value === 'string') { headers.set(name, value) }
            else { for (const item of value ?? []) { headers.append(name, item) } }
          }

          const method = incoming.method ?? 'GET'
          const requestInit: RequestInit & { duplex?: 'half' } = { method, headers }
          if (method === 'POST') {
            requestInit.body = Readable.toWeb(incoming) as ReadableStream<Uint8Array>
            requestInit.duplex = 'half'
          }
          const endpoint = new URL('/api/translate', `http://${incoming.headers.host ?? 'localhost'}`)
          const request = new Request(endpoint, requestInit)
          const response = await onRequest({ request, env: { CHOOSEC_API_KEY } })
          outgoing.statusCode = response.status
          response.headers.forEach((value, name) => { outgoing.setHeader(name, value) })
          outgoing.end(Buffer.from(await response.arrayBuffer()))
        })().catch(() => {
          outgoing.statusCode = 500
          outgoing.setHeader('Content-Type', 'application/json')
          outgoing.setHeader('Cache-Control', 'no-store')
          outgoing.end(JSON.stringify({ error: 'Translation development handler failed' }))
        })
      })
    },
  }
}
