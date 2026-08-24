import z from '@deepseek-ai/schemastery';
import { installStickyRouting } from './sticky.js';
import { ensureGrokBuildPreset } from './preset.js';
export const name = '@dsh-external/dsh-grok-build-cache';
export const inject = ['llm'];
export const Config = z.object({
    authorPreset: z.boolean().default(true),
});
export function apply(ctx, config) {
    installStickyRouting(ctx);
    if (config.authorPreset) {
        ctx.effect(() => {
            const task = ensureGrokBuildPreset(ctx);
            return () => {
                void task;
            };
        }, 'dsh-grok-build-cache: author grok-build preset');
    }
}
export { GROK_BUILD_SYSTEM_PROMPT, PRESET_ID } from './prompt.js';
export { buildGrokBuildPrefix } from './user-info.js';
//# sourceMappingURL=index.js.map