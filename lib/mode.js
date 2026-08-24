import { createUserMessage } from '@deepseek-ai/dsh-llm';
import { buildGrokBuildPrefix } from './user-info.js';
export const name = 'grok-build-mode';
export const inject = ['systemPrompt'];
const PLUGIN = '@dsh-external/dsh-grok-build-cache';
function isGrokPrefix(message) {
    return message?.source?.kind === 'plugin' && message.source.plugin === PLUGIN;
}
export function apply(ctx) {
    ctx.on('agent/pre-step', (async (payload, next) => {
        const { agent, messages, step, signal } = payload;
        const decision = await next();
        if (decision.kind === 'reject')
            return decision;
        if (step !== 1)
            return decision;
        const already = messages.some(isGrokPrefix)
            || decision.messages.some(isGrokPrefix)
            || agent.session.events.some((event) => event.type === 'user/message' && isGrokPrefix(event.data));
        if (already)
            return decision;
        signal.throwIfAborted();
        const cwd = agent.session.header.cwd ?? process.cwd();
        const text = await buildGrokBuildPrefix(cwd);
        signal.throwIfAborted();
        const prefix = createUserMessage({
            content: [{ type: 'text', text }],
            source: {
                kind: 'plugin',
                plugin: PLUGIN,
                form: 'snapshot',
                sections: [{ name: 'grok-build:user-info', text }],
            },
        });
        return {
            ...decision,
            messages: [prefix, ...decision.messages],
        };
    }));
}
//# sourceMappingURL=mode.js.map