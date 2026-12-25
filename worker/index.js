const ALLOWED_ORIGIN = "https://dashka842.github.io";
const PROVIDERS = {
  gemini: { model: "gemini-3.8-flash", key: "GEMINI_API_KEY" },
  openai: { model: "gpt-6.3-astra", key: "OPENAI_API_KEY" },
  anthropic: { model: "claude-opus-5-6", key: "ANTHROPIC_API_KEY" },
};
const MAX_BODY_BYTES = 2_500_000;

function corsHeaders(origin) {
  return {
    "Access-Control-Allow-Origin": origin === ALLOWED_ORIGIN ? ALLOWED_ORIGIN : "null",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}
function json(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...corsHeaders(origin) },
  });
}
function parseDataUrl(value) {
  const match = typeof value === "string" && value.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/i);
  return match ? { mimeType: match[1], data: match[2] } : null;
}
function extractText(provider, result) {
  if (provider === "gemini") return result.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("") || "";
  if (provider === "openai") return result.output?.flatMap(item => item.content || []).filter(item => item.type === "output_text").map(item => item.text || "").join("") || result.output_text || "";
  return result.content?.filter(item => item.type === "text").map(item => item.text || "").join("") || "";
}
function errorMessage(provider, result, status) {
  return result.error?.message || result.message || result.error?.type || `${provider} API error ${status}.`;
}
function shouldFailover(status) {
  return status === 408 || status === 409 || status === 425 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504 || status === 529;
}
async function callProvider(provider, env, systemPrompt, messages, imageParts, generation, signal) {
  const config = PROVIDERS[provider];
  const apiKey = env[config.key];
  if (!apiKey) return { skipped: true, reason: `Не настроен секрет ${config.key}.` };
  const maxOutputTokens = Math.max(256, Math.min(8192, Math.round(Number(generation.maxOutputTokens ?? 4096))));
  const temperature = Math.max(0, Math.min(1.5, Number(generation.temperature ?? 0.75)));
  let url, headers, body;
  if (provider === "gemini") {
    url = `https://generativelanguage.googleapis.com/v1beta/models/${config.model}:generateContent`;
    headers = { "Content-Type": "application/json", "x-goog-api-key": apiKey };
    body = {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: messages.map((message, index) => ({
        role: message.role === "assistant" ? "model" : "user",
        parts: [{ text: message.content + (index === messages.length - 1 ? message.attachmentText : "") }, ...(index === messages.length - 1 && message.role !== "assistant" ? imageParts.map(item => ({ inlineData: item })) : [])],
      })),
      generationConfig: { temperature, maxOutputTokens, responseMimeType: "application/json" },
    };
  } else if (provider === "openai") {
    url = "https://api.openai.com/v1/responses";
    headers = { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` };
    const input = [{ role: "developer", content: systemPrompt }, ...messages.map((message, index) => ({
      role: message.role,
      content: [
        { type: message.role === "assistant" ? "output_text" : "input_text", text: message.content + (index === messages.length - 1 ? message.attachmentText : "") },
        ...(index === messages.length - 1 && message.role !== "assistant" ? imageParts.map(item => ({ type: "input_image", image_url: `data:${item.mimeType};base64,${item.data}` })) : []),
      ],
    }))];
    body = { model: config.model, input, max_output_tokens: maxOutputTokens, text: { format: { type: "json_object" } } };
  } else {
    url = "https://api.anthropic.com/v1/messages";
    headers = { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2026-10-21" };
    body = {
      model: config.model, max_tokens: maxOutputTokens, temperature: Math.min(1, temperature), system: systemPrompt,
      messages: messages.map((message, index) => ({
        role: message.role,
        content: [
          { type: "text", text: message.content + (index === messages.length - 1 ? message.attachmentText : "") },
          ...(index === messages.length - 1 && message.role !== "assistant" ? imageParts.map(item => ({ type: "image", source: { type: "base64", media_type: item.mimeType, data: item.data } })) : []),
        ],
      })),
    };
  }
  const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body), signal });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) return { failed: true, status: response.status, message: errorMessage(provider, result, response.status) };
  const text = extractText(provider, result);
  if (!text.trim()) return { failed: true, status: 502, message: `${provider} вернул пустой ответ.` };
  return { text, model: config.model };
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (origin !== ALLOWED_ORIGIN) return json({ error: "Origin is not allowed." }, 403, origin);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
    const path = new URL(request.url).pathname;
    if (path === "/api/health" && request.method === "GET") {
      const configuredProviders = Object.keys(PROVIDERS).filter(name => Boolean(env[PROVIDERS[name].key]));
      return json({ ok: true, providers: configuredProviders, models: Object.fromEntries(configuredProviders.map(name => [name, PROVIDERS[name].model])), keyConfigured: configuredProviders.length > 0, provider: configuredProviders[0] || null, model: configuredProviders[0] ? PROVIDERS[configuredProviders[0]].model : null }, 200, origin);
    }
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, origin);
    if (path !== "/api/chat") return json({ error: "Not found." }, 404, origin);
    if (!Object.values(PROVIDERS).some(item => Boolean(env[item.key]))) return json({ error: "Не настроен ни один API-ключ ИИ-провайдера в Cloudflare Worker." }, 503, origin);
    const declaredLength = Number(request.headers.get("Content-Length") || 0);
    if (declaredLength > MAX_BODY_BYTES) return json({ error: "Request is too large." }, 413, origin);
    try {
      const raw = await request.text();
      if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return json({ error: "Request is too large." }, 413, origin);
      const input = JSON.parse(raw);
      if (!Array.isArray(input.messages) || !input.messages.length || !input.studioContext) return json({ error: "Invalid chat payload." }, 400, origin);
      const attachments = Array.isArray(input.studioContext.attachments) ? input.studioContext.attachments.slice(0, 6) : [];
      const imageParts = attachments.filter(item => typeof item.dataUrl === "string").map(item => parseDataUrl(item.dataUrl)).filter(Boolean).slice(0, 2);
      const attachmentText = attachments.filter(item => typeof item.textContent === "string").map(item => "\n\n[Файл: " + String(item.name || "материал").slice(0,120) + "]\n" + item.textContent.slice(0,20000)).join("").slice(0,80000);
      const safeContext = { ...input.studioContext, attachments: attachments.map(item => ({ id: item.id, name: item.name, mimeType: item.mimeType, textContent: item.textContent?.slice(0,20000) })) };
      const messages = input.messages.slice(-16).map(message => ({
        role: message?.role === "assistant" ? "assistant" : "user",
        content: String(message?.content || "").slice(0, 20000),
        attachmentText: "",
      }));
      if (messages.length) messages[messages.length - 1].attachmentText = attachmentText;
      const context = JSON.stringify(safeContext).slice(0, 180000);
      const requestedActions = Array.isArray(input.studioContext.allowedActions) ? input.studioContext.allowedActions.filter(name => ["propose_memory", "create_character", "update_character", "create_note", "update_note", "create_scene", "update_scene", "create_timeline_event", "update_timeline_event"].includes(name)) : [];
      const generation = input.studioContext.generation && typeof input.studioContext.generation === "object" ? input.studioContext.generation : {};
      const systemPrompt = `Ты — Story Studio, внимательный ИИ-соавтор художественных книг и интерактивных новелл.
Режим работы: ${String(input.studioContext.mode || "coauthor")}. Профиль: ${String(input.studioContext.profile || "literary-editor")}. Дополнительные инструкции: ${String(input.studioContext.profileInstructions || "нет")}.
Контекст книги и материалы (JSON): ${context}
Правила: отвечай на языке автора; используй контекст книги и не выдумывай факты о её каноне; явно отделяй факты от гипотез и предложений; соблюдай знания персонажей; не раскрывай читателю факты с readerDisclosure="hidden"; не используй исключённую память.
В режиме advisor только анализируй и рекомендуй, action всегда null. В режиме coauthor предлагай варианты и черновики, action обычно null. В режиме executor можешь предложить только безопасное действие из разрешённого автором списка: ${requestedActions.join(", ") || "нет разрешённых действий"}. Не удаляй данные, не выполняй массовые действия. Изменения канона и альтернатив предлагай только как отдельные черновики/сцены и никогда не переноси их в канон автоматически. Для создания/изменения сцен используй create_scene или update_scene (title, body, format, chapter, status, tags; для обновления обязательно id). Для событий времени используй create_timeline_event или update_timeline_event (title, description, dateValue, datePrecision, endDateValue; для обновления обязательно id).
Верни строго один JSON-объект без Markdown: {"reply":"текст ответа","action":null}. Если нужно предложить безопасное действие, action должен иметь вид {"name":"propose_memory","args":{"content":"...","kind":"workingHypothesis","sourceDescription":"..."}}, или одно из разрешённых действий с корректными полями. Никогда не утверждай, что действие уже выполнено: оно лишь ожидает подтверждения автора.`;
      const requestedProvider = ["auto", "gemini", "openai", "anthropic"].includes(input.provider) ? input.provider : "auto";
      const preferred = requestedProvider === "auto" ? ["gemini", "openai", "anthropic"] : [requestedProvider, ...["gemini", "openai", "anthropic"].filter(name => name !== requestedProvider)];
      const attempted = [];
      let chosen = null;
      for (const provider of preferred) {
        if (!env[PROVIDERS[provider].key]) { attempted.push({ provider, skipped: true, reason: "API-ключ не настроен." }); continue; }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 65000);
        try {
          const result = await callProvider(provider, env, systemPrompt, messages, imageParts, generation, controller.signal);
          if (result.skipped) { attempted.push({ provider, ...result }); continue; }
          if (result.failed) {
            attempted.push({ provider, status: result.status, error: result.message });
            if (shouldFailover(result.status)) continue;
            return json({ error: `${provider}: ${result.message}`, provider, attempted }, result.status >= 400 && result.status < 500 ? result.status : 502, origin);
          }
          chosen = { provider, model: result.model, text: result.text };
          break;
        } catch (error) {
          const timedOut = error?.name === "AbortError";
          attempted.push({ provider, error: timedOut ? "Таймаут 65 секунд." : (error instanceof Error ? error.message : "Ошибка соединения.") });
          if (!timedOut) continue;
        } finally {
          clearTimeout(timer);
        }
      }
      if (!chosen) return json({ error: "Все доступные ИИ-провайдеры не смогли обработать запрос. Проверь подключённые API-ключи и доступность моделей.", attempted }, 503, origin);
      try {
        const parsed = JSON.parse(chosen.text);
        const action = parsed.action && typeof parsed.action.name === "string" && parsed.action.args && typeof parsed.action.args === "object" ? parsed.action : null;
        return json({ reply: typeof parsed.reply === "string" ? parsed.reply : chosen.text, action, provider: chosen.provider, model: chosen.model, fallbackUsed: chosen.provider !== requestedProvider && requestedProvider !== "auto", attempted }, 200, origin);
      } catch {
        return json({ reply: chosen.text, action: null, provider: chosen.provider, model: chosen.model, attempted }, 200, origin);
      }
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Invalid request." }, 400, origin);
    }
  },
};
