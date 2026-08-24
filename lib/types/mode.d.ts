/**
 * Grok Build mode row — mounted inside the `grok-build` agent preset.
 *
 * Persona (`complete: true` + `includeRuntimeContext: false`) already owns the
 * static system prompt and suppresses DSH's churning runtime-context snapshot.
 * This row injects Grok Build's first-user-message prefix (`<user_info>` +
 * optional `<git_status>`) once, then never rewrites it.
 */
import type { Context } from '@deepseek-ai/cordis';
export declare const name = "grok-build-mode";
export declare const inject: string[];
export declare function apply(ctx: Context): void;
