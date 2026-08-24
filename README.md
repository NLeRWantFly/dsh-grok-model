# dsh-grok-model

DSH 插件包名：`@dsh-external/dsh-grok-build-cache`

照搬 [Grok Build](https://github.com/xai-org/grok-build) 与 [xAI Prompt Caching](https://docs.x.ai/developers/advanced-api-usage/prompt-caching) 的缓存布局，给 DSH 里的 Grok / `grok-build-0.1` 提高前缀命中，同时把会抖动的动态事实移出 system prompt，降低上下文干扰。

## 为什么 DSH 默认命中率很低

xAI 的缓存从 **messages 数组开头**做精确前缀匹配，并且 **cache 存在单台机器上**：

1. 必须带稳定的 `x-grok-conv-id`（Chat Completions）或 `prompt_cache_key`（Responses），请求才会 sticky 到同一台机器。DSH 的 pi-ai xAI 路由把 `sendSessionAffinityHeaders` 关了，session id 出不了网。
2. 任何对更早消息的编辑 / 删除 / 重排都会 miss。DSH 默认把沙箱策略、批准策略、当前时间等写进 **runtime-context 快照**，一变就在历史中间插一条新 user 消息，把后面整段前缀打断。
3. system prompt 里的 `{{model}}` / `{{cwd}}`、harness 身份、工具引导段一旦变化，从第一个不同 token 起全部作废。

Grok Build 自己的做法是反过来的：

| 层 | Grok Build | 这个插件 |
|---|---|---|
| system | 静态模板 `prompt.md`（政策 / 工具调用 / 沟通），不含日期、cwd、git | `complete: true` 的 Grok 模板，关掉 runtime-context |
| 第一条 user | `<user_info>` + 一次性 `<git_status>`，之后只 append | 会话第一步注入一次，永不改写 |
| 路由 | `x-grok-conv-id` = 会话 id | 拦截 xAI fetch，写入同样的 header |
| reasoning | 下一轮带回 `reasoning_content` | 仍走 DSH/pi-ai 已有 replay（thinkingSignature） |

官方文档：

- [How Prompt Caching Works](https://docs.x.ai/developers/advanced-api-usage/prompt-caching/how-it-works)
- [Maximizing Cache Hits](https://docs.x.ai/developers/advanced-api-usage/prompt-caching/maximizing-cache-hits)
- [What Breaks Caching](https://docs.x.ai/developers/advanced-api-usage/prompt-caching/multi-turn)
- [Best Practices](https://docs.x.ai/developers/advanced-api-usage/prompt-caching/best-practices)
- [Grok Build system prompt](https://github.com/xai-org/grok-build/blob/main/crates/codegen/xai-grok-agent/templates/prompt.md)

## 这个插件做什么

注入后立刻生效两件事：

1. **Host 粘性路由**（所有会话、所有 preset）  
   对 `https://api.x.ai` 的请求补：
   - `x-grok-conv-id: <sessionId>`
   - `x-grok-session-id: <sessionId>`
   - `x-grok-req-id: <uuid>`
   - Responses API 再补 `prompt_cache_key`

2. **生成 `grok-build` 模式**（从 `standard` 复制）  
   - persona 换成 Grok Build 静态 system prompt（`complete: true`）
   - `includeRuntimeContext: false`，不再每步往历史里塞动态快照
   - 挂上 mode 行：第一步注入 `<user_info>` / `<git_status>`，之后只 append

AGENTS.md、工具 schema、compaction 仍沿用 `standard`。工具引导从 system 段挪走了，政策已经写进 Grok 模板，避免两套互相抢注意力。

## 安装

```bash
git clone https://github.com/NLeRWantFly/dsh-grok-model.git
cd dsh-grok-model
npm install
npm run build   # 需要本机能解析 @deepseek-ai/* peer，或已有编译产物 lib/
```

有 `dsh-super-injector` 时：

```text
dev_inject_plugin  <本仓库绝对路径>
```

## 使用

1. 注入本插件（热注入即可，不必重启）。
2. 新建会话，在 Agent Preset 里选 **Grok Build 缓存模式**（id: `grok-build`）。
3. 模型走 xAI 的 `grok-build-0.1` / `grok-4.3` / `grok-4.6` 等。
4. 看 usage：`prompt_tokens_details.cached_tokens` 从第 2 步开始应 > 0，并随对话增长。

已有会话不要中途切换 preset（DSH 只允许空白会话换组合）。已生成的 preset 在 `~/.dsh/.agent-presets/grok-build/`，插件重载会按 Grok 模板再写一遍 persona，不丢你从 `standard` 继承的工具行。

## 刻意没搬的部分

- Grok Build TUI / `~/.grok/docs` 用户指南（DSH 不是那套 CLI）
- MiniJinja 工具名占位符（DSH 工具名已经是 `read` / `edit` / `bash` / `subagent`）
- 每轮改写 git status（官方明确：改早期消息 = miss）
- 把日期放进 system `<user_info>`（Grok Build 后来也把它挪到了第一条 user）

## 配置

```yaml
- id: dsh-grok-build-cache
  name: '@dsh-external/dsh-grok-build-cache'
  config:
    authorPreset: true   # false = 只开粘性路由，不生成/改写 grok-build preset
```
