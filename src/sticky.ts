/**
 * xAI sticky routing — the official cache-hit lever.
 *
 * Chat Completions: `x-grok-conv-id` HTTP header routes the conversation onto
 * the same server that holds the KV cache.
 * Responses API: `prompt_cache_key` in the JSON body does the same job.
 *
 * Docs: https://docs.x.ai/developers/advanced-api-usage/prompt-caching/maximizing-cache-hits
 *
 * DSH's pi-ai xAI route sets `sendSessionAffinityHeaders: false`, so the
 * session id never reaches the wire. Loop-built GenerateOptions are frozen
 * and have no headers field. Bind the session onto AsyncLocalStorage around
 * `llm/stream` and stamp the header on the outbound fetch.
 */
import { randomUUID } from 'node:crypto'
import { AsyncLocalStorage } from 'node:async_hooks'
import type { Context } from '@deepseek-ai/cordis'
import type { GenerateOptions, StreamChunk } from '@deepseek-ai/dsh-llm'

const FETCH_WRAPPED = Symbol.for('dsh-grok-build-cache.fetch-wrapped')

interface GrokStickyStore {
  convId: string
  sessionId: string
  reqId: string
}

const als = new AsyncLocalStorage<GrokStickyStore>()

function isXaiUrl(url: string): boolean {
  try {
    return new URL(url, 'http://localhost').hostname === 'api.x.ai'
  } catch {
    return url.includes('api.x.ai')
  }
}

function applyStickyHeaders(headers: Headers, store: GrokStickyStore): void {
  if (!headers.has('x-grok-conv-id')) headers.set('x-grok-conv-id', store.convId)
  if (!headers.has('x-grok-session-id')) headers.set('x-grok-session-id', store.sessionId)
  if (!headers.has('x-grok-req-id')) headers.set('x-grok-req-id', store.reqId)
}

function requestUrl(input: Parameters<typeof fetch>[0]): string {
  if (typeof input === 'string') return input
  if (input instanceof URL) return input.href
  if (typeof Request !== 'undefined' && input instanceof Request) return input.url
  return String(input)
}

function patchJsonBody(body: unknown, store: GrokStickyStore, url: string): unknown {
  if (typeof body !== 'string' || body.length === 0) return body
  if (!url.includes('/responses')) return body
  try {
    const json = JSON.parse(body) as Record<string, unknown>
    if (json === null || typeof json !== 'object' || Array.isArray(json)) return body
    if (json.prompt_cache_key === undefined) json.prompt_cache_key = store.convId
    return JSON.stringify(json)
  } catch {
    return body
  }
}

function installFetchWrapper(): () => void {
  const g = globalThis as typeof globalThis & { [FETCH_WRAPPED]?: boolean }
  if (g[FETCH_WRAPPED]) return () => {}
  const original = globalThis.fetch
  if (typeof original !== 'function') return () => {}
  g[FETCH_WRAPPED] = true

  const wrapped: typeof fetch = (input, init) => {
    const store = als.getStore()
    const url = requestUrl(input)
    if (!store || !isXaiUrl(url)) return original(input, init)

    if (typeof Request !== 'undefined' && input instanceof Request) {
      const headers = new Headers(input.headers)
      applyStickyHeaders(headers, store)
      return original(new Request(input, { headers }), init)
    }

    const headers = new Headers(init?.headers)
    applyStickyHeaders(headers, store)
    const nextInit: RequestInit = {
      ...init,
      headers,
      body: patchJsonBody(init?.body, store, url) as RequestInit['body'],
    }
    return original(input, nextInit)
  }

  globalThis.fetch = wrapped
  return () => {
    if (globalThis.fetch === wrapped) globalThis.fetch = original
    delete g[FETCH_WRAPPED]
  }
}

function bindStream(options: GenerateOptions, next: () => AsyncIterable<StreamChunk>): AsyncIterable<StreamChunk> {
  const sessionId = options.sessionId === undefined ? '' : String(options.sessionId)
  if (sessionId.length === 0) return next()
  const store: GrokStickyStore = {
    convId: sessionId,
    sessionId,
    reqId: randomUUID(),
  }
  const iterator = next()[Symbol.asyncIterator]()
  return {
    [Symbol.asyncIterator]() {
      return {
        next: () => als.run(store, () => iterator.next()),
        return: iterator.return
          ? (value?: unknown) => als.run(store, () => iterator.return!(value))
          : undefined,
        throw: iterator.throw
          ? (error?: unknown) => als.run(store, () => iterator.throw!(error))
          : undefined,
      }
    },
  }
}

/** Install sticky xAI cache routing. Disposed with the calling fiber. */
export function installStickyRouting(ctx: Context): void {
  ctx.effect(() => {
    const uninstallFetch = installFetchWrapper()
    const off = ctx.on('llm/stream', (options, next) => bindStream(options, next))
    return () => {
      off()
      uninstallFetch()
    }
  }, 'dsh-grok-build-cache: x-grok-conv-id sticky routing')
}
