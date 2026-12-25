const ALLOWED_ORIGIN = "https://dashka842.github.io";
const GEMINI_MODEL = "gemini-3.8-flash";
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
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (origin !== ALLOWED_ORIGIN) return json({ error: "Origin is not allowed." }, 403, origin);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(origin) });
    if (new URL(request.url).pathname === "/api/health" && request.method === "GET") return json({ ok: true, provider: "Gemini", model: GEMINI_MODEL, keyConfigured: Boolean(env.GEMINI_API_KEY) }, 200, origin);
    if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, origin);
    if (new URL(request.url).pathname !== "/api/chat") return json({ error: "Not found." }, 404, origin);
    if (!env.GEMINI_API_KEY) return json({ error: "Gemini server key is not configured yet." }, 503, origin);
    const declaredLength = Number(request.headers.get("Content-Length") || 0);
    if (declaredLength > MAX_BODY_BYTES) return json({ error: "Request is too large." }, 413, origin);
    try {
      const raw = await request.text();
      if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return json({ error: "Request is too large." }, 413, origin);
      const input = JSON.parse(raw);
      if (!Array.isArray(input.messages) || !input.messages.length || !input.studioContext) return json({ error: "Invalid chat payload." }, 400, origin);
      const attachments = Array.isArray(input.studioContext.attachments) ? input.studioContext.attachments.slice(0, 6) : [];
      const imageParts = attachments.filter(item => typeof item.dataUrl === "string" && /^data:image\/(png|jpeg|webp);base64,/i.test(item.dataUrl)).slice(0, 2).map(item => {
        const match = item.dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/i);
        return match ? { inlineData: { mimeType: match[1], data: match[2] } } : null;
      }).filter(Boolean);
      const attachmentText = attachments.filter(item => typeof item.textContent === "string").map(item => "\n\n[Файл: " + String(item.name || "материал").slice(0,120) + "]\n" + item.textContent.slice(0,20000)).join("").slice(0,80000);
      const safeContext = { ...input.studioContext, attachments: attachments.map(item => ({ id: item.id, name: item.name, mimeType: item.mimeType, textContent: item.textContent?.slice(0,20000) })) };
      const messages = input.messages.slice(-16).map((message, index, list) => ({
        role: message?.role === "assistant" ? "model" : "user",
        parts: [{ text: String(message?.content || "").slice(0, 20000) + (index === list.length - 1 ? attachmentText : "") }, ...(index === list.length - 1 && message?.role !== "assistant" ? imageParts : [])],
      }));
      const context = JSON.stringify(safeContext).slice(0, 180000);
      const requestedActions = Array.isArray(input.studioContext.allowedActions) ? input.studioContext.allowedActions.filter(name => ["propose_memory", "create_character", "update_character", "create_note", "update_note", "create_scene", "update_scene", "create_timeline_event", "update_timeline_event"].includes(name)) : [];
      const generation = input.studioContext.generation && typeof input.studioContext.generation === "object" ? input.studioContext.generation : {};
      const temperature = Math.max(0, Math.min(1.5, Number(generation.temperature ?? 0.75)));
      const maxOutputTokens = Math.max(256, Math.min(8192, Math.round(Number(generation.maxOutputTokens ?? 4096))));
      const systemPrompt = `Ты — Story Studio, внимательный ИИ-соавтор художественных книг и интерактивных новелл.
Режим работы: ${String(input.studioContext.mode || "coauthor")}. Профиль: ${String(input.studioContext.profile || "literary-editor")}. Дополнительные инструкции: ${String(input.studioContext.profileInstructions || "нет")}.
Контекст книги и материалы (JSON): ${context}
Правила: отвечай на языке автора; используй контекст книги и не выдумывай факты о её каноне; явно отделяй факты от гипотез и предложений; соблюдай знания персонажей; не раскрывай читателю факты с readerDisclosure="hidden"; не используй исключённую память.
В режиме advisor только анализируй и рекомендуй, action всегда null. В режиме coauthor предлагай варианты и черновики, action обычно null. В режиме executor можешь предложить только безопасное действие из разрешённого автором списка: ${requestedActions.join(", ") || "нет разрешённых действий"}. Не удаляй данные, не выполняй массовые действия. Изменения канона и альтернатив предлагай только как отдельные черновики/сцены и никогда не переноси их в канон автоматически. Для создания/изменения сцен используй create_scene или update_scene (title, body, format, chapter, status, tags; для обновления обязательно id). Для событий времени используй create_timeline_event или update_timeline_event (title, description, dateValue, datePrecision, endDateValue; для обновления обязательно id).
Верни строго один JSON-объект без Markdown: {"reply":"текст ответа","action":null}. Если нужно предложить безопасное действие, action должен иметь вид {"name":"propose_memory","args":{"content":"...","kind":"workingHypothesis","sourceDescription":"..."}}, или одно из разрешённых действий с корректными полями. Никогда не утверждай, что действие уже выполнено: оно лишь ожидает подтверждения автора.`;
      const upstreamController = new AbortController();
      const upstreamTimeout = setTimeout(() => upstreamController.abort(), 65000);
      let upstream;
      try {
        upstream = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
          signal: upstreamController.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: messages,
            generationConfig: { temperature, maxOutputTokens, responseMimeType: "application/json" },
          }),
        });
      } catch (error) {
        if (error?.name === "AbortError") return json({ error: "Gemini не ответил за 65 секунд. Попробуй отправить запрос ещё раз." }, 504, origin);
        throw error;
      } finally {
        clearTimeout(upstreamTimeout);
      }
      const result = await upstream.json().catch(() => ({}));
      if (!upstream.ok) return json({ error: result.error?.message || `Gemini API error ${upstream.status}.` }, 502, origin);
      const modelText = result.candidates?.[0]?.content?.parts?.map(part => part.text || "").join("") || "";
      if (!modelText.trim()) return json({ error: "Gemini returned an empty response." }, 502, origin);
      try {
        const parsed = JSON.parse(modelText);
        const action = parsed.action && typeof parsed.action.name === "string" && parsed.action.args && typeof parsed.action.args === "object" ? parsed.action : null;
        return json({ reply: typeof parsed.reply === "string" ? parsed.reply : modelText, action }, 200, origin);
      } catch {
        return json({ reply: modelText, action: null }, 200, origin);
      }
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Invalid request." }, 400, origin);
    }
  },
};
