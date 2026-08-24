/**
 * Grok Build mode row — mounted inside the `grok-build` agent preset.
 *
 * Persona (`complete: true` + `includeRuntimeContext: false`) already owns the
 * static system prompt and suppresses DSH's churning runtime-context snapshot.
 * This row injects Grok Build's first-user-message prefix (`<user_info>` +
 * optional `<git_status>`) once, then never rewrites it.
 */
import type { Context } from '@deepseek-ai/cordis'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { buildGrokBuildPrefix } from './user-info.js'

export const name = 'grok-build-mode'
export const inject = ['systemPrompt']

const PLUGIN = '@dsh-external/dsh-grok-build-cache'

interface Sourced {
  source?: {
    kind?: string
    plugin?: string
  }
}

function isGrokPrefix(message: Sourced | undefined): boolean {
  return message?.source?.kind === 'plugin' && message.source.plugin === PLUGIN
}

export function apply(ctx: Context): void {
  ctx.on('agent/pre-step' as never, (async (payload: {
    agent: {
      session: {
        header: { cwd?: string }
        events: Array<{ type: string; data?: unknown }>
      }
    }
    messages: Sourced[]
    step: number
    signal: AbortSignal
  }, next: () => Promise<{ kind: string; messages: Sourced[] }>) => {
    const { agent, messages, step, signal } = payload
    const decision = await next()
    if (decision.kind === 'reject') return decision
    if (step !== 1) return decision

    const already = messages.some(isGrokPrefix)
      || decision.messages.some(isGrokPrefix)
      || agent.session.events.some((event) => event.type === 'user/message' && isGrokPrefix(event.data as Sourced))
    if (already) return decision

    signal.throwIfAborted()
    const cwd = agent.session.header.cwd ?? process.cwd()
    const text = await buildGrokBuildPrefix(cwd)
    signal.throwIfAborted()
    const prefix = createUserMessage({
      content: [{ type: 'text', text }],
      source: {
        kind: 'plugin',
        plugin: PLUGIN,
        form: 'snapshot',
        sections: [{ name: 'grok-build:user-info', text }],
      },
    })
    return {
      ...decision,
      messages: [prefix, ...decision.messages],
    }
  }) as never)
}
