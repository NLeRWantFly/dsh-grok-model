/**
 * @dsh-external/dsh-grok-build-cache
 *
 * Host-plane toolkit that:
 * 1. stamps xAI's official sticky-cache headers (`x-grok-conv-id`) so Grok
 *    requests stay on the same server that holds the KV cache;
 * 2. authors the `grok-build` agent preset from `standard`, with Grok Build's
 *    complete static system prompt and a one-shot `<user_info>` / `<git_status>`
 *    first user message — the layout xAI documents for maximizing cache hits
 *    while keeping churning facts out of the system prefix.
 *
 * Official docs:
 * - https://docs.x.ai/developers/advanced-api-usage/prompt-caching
 * - https://docs.x.ai/developers/advanced-api-usage/prompt-caching/maximizing-cache-hits
 * - https://docs.x.ai/developers/advanced-api-usage/prompt-caching/multi-turn
 * - https://github.com/xai-org/grok-build/blob/main/crates/codegen/xai-grok-agent/templates/prompt.md
 */
import type { Context } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery';
export declare const name = "@dsh-external/dsh-grok-build-cache";
export declare const inject: string[];
export interface Config {
    /** Author / refresh the `grok-build` preset on load. */
    authorPreset: boolean;
}
export declare const Config: z<Schemastery.ObjectS<{
    authorPreset: z<boolean, boolean>;
}>, Schemastery.ObjectT<{
    authorPreset: z<boolean, boolean>;
}>>;
export declare function apply(ctx: Context, config: Config): void;
export { GROK_BUILD_SYSTEM_PROMPT, PRESET_ID } from './prompt.js';
export { buildGrokBuildPrefix } from './user-info.js';
