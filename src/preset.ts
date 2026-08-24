/**
 * Author the `grok-build` agent preset from `standard`, then rewrite its
 * persona into Grok Build's complete static system prompt and attach the
 * mode row that injects the one-shot user_info prefix.
 */
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { readFile, writeFile } from 'node:fs/promises'
import type { Context } from '@deepseek-ai/cordis'
import { GROK_BUILD_SYSTEM_PROMPT, PRESET_DESCRIPTION, PRESET_ID, PRESET_NAME } from './prompt.js'

const PERSONA_BEGIN = '# ── grok-build cache identity (managed by dsh-grok-build-cache) ──'
const PERSONA_END = '# ── end grok-build cache identity ──'

interface PresetRow {
  id: string
  trust: string
  path: string
}

interface AgentPresetRoster {
  authorable: boolean
  resolve(id: string): Promise<PresetRow>
  copy(from: string, id: string, name?: string): Promise<void>
}

function indentBlock(text: string, spaces: number): string {
  const pad = ' '.repeat(spaces)
  return text
    .split('\n')
    .map((line) => (line.length === 0 ? pad : pad + line))
    .join('\n')
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function modeEntryPath(): string {
  return join(dirname(fileURLToPath(import.meta.url)), 'mode.js').replace(/\\/g, '/')
}

function personaAndModeYaml(): string {
  return `${PERSONA_BEGIN}
- id: persona
  name: '@deepseek-ai/dsh-persona'
  config:
    complete: true
    includeRuntimeContext: false
    text: |
${indentBlock(GROK_BUILD_SYSTEM_PROMPT.trimEnd(), 6)}

- id: grok-build-mode
  name: ${JSON.stringify(modeEntryPath())}
${PERSONA_END}
`
}

function stripManaged(source: string): string {
  const managed = new RegExp(`${escapeRegExp(PERSONA_BEGIN)}[\\s\\S]*?${escapeRegExp(PERSONA_END)}\\n?`, 'g')
  return source.replace(managed, '')
}

function stripRootBlock(source: string, id: string): string {
  const pattern = new RegExp(`- id: ${escapeRegExp(id)}\\b[\\s\\S]*?(?=\\n- id: |\\n# ──|$)`, 'g')
  return source.replace(pattern, '')
}

async function rewriteComposition(path: string): Promise<void> {
  const original = await readFile(path, 'utf8')
  let next = stripManaged(original)
  next = stripRootBlock(next, 'persona')
  next = stripRootBlock(next, 'grok-build-mode')
  next = next.replace(/\n{3,}/g, '\n\n')
  const identity = personaAndModeYaml()
  if (next.includes('- id: agent-instructions')) {
    next = next.replace('- id: agent-instructions', `${identity}\n- id: agent-instructions`)
  } else {
    next = next.trimEnd() + '\n' + identity
  }
  if (next === original) return
  await writeFile(path, next, 'utf8')
}

async function writeMetadata(directory: string): Promise<void> {
  const body = `name: ${PRESET_NAME}\ndescription: ${PRESET_DESCRIPTION}\norder: 20\n`
  const current = await readFile(join(directory, 'preset.yml'), 'utf8').catch(() => '')
  if (current === body) return
  await writeFile(join(directory, 'preset.yml'), body, 'utf8')
}

export async function ensureGrokBuildPreset(ctx: Context): Promise<string | undefined> {
  const roster = ctx.get('agentPresets') as AgentPresetRoster | undefined
  if (roster === undefined) {
    ctx.logger.warn('dsh-grok-build-cache: agentPresets missing; skip grok-build preset authoring')
    return undefined
  }
  if (!roster.authorable) {
    ctx.logger.warn('dsh-grok-build-cache: no writable preset root; skip grok-build preset authoring')
    return undefined
  }

  let existing: PresetRow | undefined
  try {
    existing = await roster.resolve(PRESET_ID)
  } catch {
    existing = undefined
  }

  if (existing === undefined) {
    try {
      await roster.copy('standard', PRESET_ID, PRESET_NAME)
    } catch (error) {
      ctx.logger.warn('dsh-grok-build-cache: copy standard → grok-build failed: %o', error)
      return undefined
    }
    try {
      existing = await roster.resolve(PRESET_ID)
    } catch (error) {
      ctx.logger.warn('dsh-grok-build-cache: grok-build copied but could not be resolved: %o', error)
      return undefined
    }
  }

  if (existing.trust !== 'user') {
    ctx.logger.warn('dsh-grok-build-cache: preset "%s" is not user-authored; leaving it untouched', PRESET_ID)
    return existing.id
  }

  try {
    await rewriteComposition(existing.path)
    await writeMetadata(dirname(existing.path))
    ctx.logger.info('dsh-grok-build-cache: grok-build preset ready at %s', existing.path)
    return existing.id
  } catch (error) {
    ctx.logger.warn('dsh-grok-build-cache: failed to rewrite grok-build preset: %o', error)
    return existing.id
  }
}
