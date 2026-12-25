# AI provider setup

Story Studio sends every AI request through the Cloudflare Worker. Provider API keys are server-side secrets and must never be added to the frontend, repository files, or workspace backup.

## Supported providers

- Gemini: `GEMINI_API_KEY` (already used by the current installation)
- OpenAI: `OPENAI_API_KEY`
- Anthropic Claude: `ANTHROPIC_API_KEY`

## Add optional providers

1. Open the Cloudflare dashboard and select the `story-studio-gemini` Worker.
2. Open **Settings → Variables and Secrets**.
3. Add each provider key as a **Secret**, using the exact names above.
4. Save and redeploy the Worker (or merge a change under `worker/` to trigger the deployment workflow).

Do not paste API keys into Story Studio, GitHub source files, chat messages, or screenshots.

## Provider selection

In the AI chat, open **Настройки ИИ → ИИ-провайдер**.

- **Автоматический выбор с резервом** tries configured providers in order: Gemini, OpenAI, Claude.
- Selecting one provider tries it first, then the other configured providers if it is temporarily unavailable.
- Rate limits, overload responses, server errors, and timeouts trigger failover. Authentication and invalid-request errors are surfaced instead of silently switching providers.

The Worker health endpoint reports which provider secrets are configured, never their values.
