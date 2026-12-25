# AI provider setup

Story Studio sends AI requests through the Cloudflare Worker. API keys stay server-side and must never be added to frontend code, repository files, or workspace backups.

## Supported providers

- Gemini: `GEMINI_API_KEY` (existing primary provider)
- Groq: `GROQ_API_KEY` (free-tier fallback, subject to Groq rate limits)

OpenAI, Claude, and OpenRouter are intentionally not enabled in this free setup. No request is sent to a paid provider.

## Add Groq

1. Open the Cloudflare dashboard and select the `story-studio-gemini` Worker.
2. Open **Settings → Variables and Secrets**.
3. Add a **Secret** named `GROQ_API_KEY` and paste the key from GroqCloud.
4. Save and redeploy the Worker (or merge this change to trigger the deployment workflow).

Keep `GEMINI_API_KEY` as it is. Never paste API keys into Story Studio, GitHub source files, chat messages, or screenshots.

## Provider selection

In the AI chat, open **Настройки ИИ → ИИ-провайдер**.

- **Автоматический выбор с резервом** tries Gemini first, then Groq if Gemini is overloaded, rate-limited, unavailable, or times out.
- Selecting Gemini or Groq tries that provider first, then the other free provider if it is temporarily unavailable.
- Groq uses the `openai/gpt-oss-120b` text model on its Free plan (10 requests/minute and 100 requests/day at the current published limits). Image attachments are not forwarded to Groq; if a request contains images and Gemini fails, the Worker reports that Groq cannot process that image request.

The Worker health endpoint reports configured provider names and model IDs, never secret values.
