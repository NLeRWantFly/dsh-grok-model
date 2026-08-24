/**
 * Grok Build first-user-message prefix.
 *
 * Source: xai-org/grok-build `crates/codegen/xai-grok-shell/src/session/user_message.rs`
 * (`construct_user_message_minimal` + `format_vcs_status_block`).
 *
 * This is a snapshot in time. It is injected once and never rewritten, so it
 * stays in the cacheable prefix for the rest of the session.
 */
import { execFile } from 'node:child_process'
import { platform } from 'node:os'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/** Per-repo character cap applied to git status at render time (Grok Build). */
export const GIT_STATUS_CHARACTER_LIMIT = 10_000

export const USER_INFO_DATE_MARKER = "Today's date:"

export function resolveShellDisplay(): string {
  const envShell = process.env.SHELL
  if (envShell && envShell.length > 0) return envShell
  if (platform() === 'win32') {
    return process.env.ComSpec || 'powershell.exe'
  }
  return '/bin/sh'
}

export function formatTodayLocal(now = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function constructUserInfo(input: {
  os: string
  shell: string
  cwd: string
  today: string
}): string {
  return `<user_info>
OS Version: ${input.os}
Shell: ${input.shell}
Workspace Path: ${input.cwd}
${USER_INFO_DATE_MARKER} ${input.today}
Note: Prefer using relative paths over absolute paths as tool call args when possible.
</user_info>`
}

export function normalizeGitStatus(status: string): string | undefined {
  const trimmed = status.trim()
  if (trimmed.length === 0) return undefined
  if (trimmed.length <= GIT_STATUS_CHARACTER_LIMIT) return trimmed
  let end = GIT_STATUS_CHARACTER_LIMIT
  while (end > 0 && trimmed.charCodeAt(end - 1) >= 0xdc00 && trimmed.charCodeAt(end - 1) <= 0xdfff) {
    end -= 1
  }
  let truncated = trimmed.slice(0, end)
  const nl = truncated.lastIndexOf('\n')
  if (nl > 0) truncated = truncated.slice(0, nl)
  return `${truncated}\n\n... (git status truncated)`
}

export function formatVcsStatusBlock(status: string, kind: 'git' | 'jj'): string {
  if (kind === 'jj') {
    return `\n\n<jj_status>
This is the Jujutsu (jj) status at the start of the conversation. This is a jj-managed repository — use \`jj\` commands instead of \`git\`. There is no staging area; all changes are part of the working-copy commit (@). Use \`jj describe\` to set commit messages and \`jj new\` to finalize changes.
${status}
</jj_status>
`
  }
  return `\n\n<git_status>
This is the git status at the start of the conversation. Note that this status is a snapshot in time, and will not update during the conversation.
${status}
</git_status>
`
}

async function run(cmd: string, args: string[], cwd: string, timeoutMs: number): Promise<string | undefined> {
  try {
    const { stdout } = await execFileAsync(cmd, args, {
      cwd,
      timeout: timeoutMs,
      windowsHide: true,
      maxBuffer: 1024 * 1024,
      encoding: 'utf8',
    })
    return stdout
  } catch {
    return undefined
  }
}

export async function computeVcsStatusBlock(cwd: string, timeoutMs = 5000): Promise<string | undefined> {
  const jj = await run('jj', ['status'], cwd, timeoutMs)
  if (jj !== undefined) {
    const normalized = jj.trim()
    if (normalized.length > 0) return formatVcsStatusBlock(normalized, 'jj')
  }
  const git = await run(
    'git',
    ['-c', 'core.quotepath=false', 'status', '--short', '--branch', '--untracked-files=normal'],
    cwd,
    timeoutMs,
  )
  if (git === undefined) return undefined
  const normalized = normalizeGitStatus(git)
  if (normalized === undefined) return undefined
  return formatVcsStatusBlock(normalized, 'git')
}

export async function buildGrokBuildPrefix(cwd: string): Promise<string> {
  const userInfo = constructUserInfo({
    os: platform(),
    shell: resolveShellDisplay(),
    cwd,
    today: formatTodayLocal(),
  })
  const vcs = await computeVcsStatusBlock(cwd)
  return vcs ? `${userInfo}${vcs}` : userInfo
}
