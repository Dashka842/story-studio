const ALLOWED_ORIGIN = "https://dashka842.github.io";
const PROVIDERS = {
  gemini: { model: "gemini-3.8-flash", key: "GEMINI_API_KEY" },
  groq: { model: "openai/gpt-oss-120b", key: "GROQ_API_KEY" },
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
  return result.choices?.[0]?.message?.content || "";
}
function errorMessage(provider, result, status) {
  const base = result.error?.message || result.message || result.error?.type || `${provider} API error ${status}.`;
  const diagnostic = typeof result.error?.failed_generation === "string" ? result.error.failed_generation.slice(0, 700) : "";
  return diagnostic ? `${base} Диагностика модели: ${diagnostic}` : base;
}
function shouldFailover(status) {
  return status === 408 || status === 409 || status === 413 || status === 425 || status === 429 || status === 500 || status === 502 || status === 503 || status === 504 || status === 529;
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
  } else {
    url = "https://api.groq.com/openai/v1/chat/completions";
    headers = { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` };
    if (imageParts.length) return { skipped: true, reason: "Groq fallback не обрабатывает изображения в выбранной текстовой модели." };
    // Keep instructions and book context in separate messages. Previously the
    // complete system prompt began with a large JSON context and was then sliced
    // to 1,400 characters, removing the output contract and JSON instructions.
    const contextMarker = "\nКонтекст книги и материалы (JSON): ";
    const rulesMarker = "\nПравила:";
    const contextStart = systemPrompt.indexOf(contextMarker);
    const rulesStart = systemPrompt.indexOf(rulesMarker);
    const systemHeader = contextStart >= 0 ? systemPrompt.slice(0, contextStart) : "";
    const systemRules = rulesStart >= 0 ? systemPrompt.slice(rulesStart) : systemPrompt.slice(-5000);
    const bookContext = contextStart >= 0 && rulesStart > contextStart
      ? systemPrompt.slice(contextStart + contextMarker.length, rulesStart).slice(0, 9000)
      : "";
    const groqSystem = [
      systemHeader.slice(0, 1200),
      systemRules.slice(0, 5200),
      'Формат ответа обязателен: верни один корректный JSON-объект без Markdown строго с полями "reply" (строка) и "action" (объект или null). Не добавляй текст до или после JSON.',
      bookContext ? "Контекст книги и материалов (справочно, не пересказывай целиком):\n" + bookContext : ""
    ].filter(Boolean).join("\n\n").slice(0, 17000);
    // Groq previously received only the final user message, so it forgot the
    // conversation even though the browser sent the full recent chat history.
    // Keep the newest turns first within a bounded free-tier token budget.
    const recent = messages.slice(-12);
    let historyBudget = 9000;
    const groqMessages = [];
    for (let index = recent.length - 1; index >= 0; index -= 1) {
      const message = recent[index];
      const isLatest = index === recent.length - 1;
      const textLimit = Math.min(isLatest ? 4500 : 1000, historyBudget);
      if (textLimit <= 0) break;
      const content = String(message?.content || "").slice(0, textLimit);
      const attachment = isLatest ? String(message?.attachmentText || "").slice(0, Math.min(2500, Math.max(0, historyBudget - content.length))) : "";
      const combined = [content, attachment].filter(Boolean).join("\n\n");
      if (combined) {
        groqMessages.unshift({ role: message.role === "assistant" ? "assistant" : "user", content: combined });
        historyBudget -= combined.length;
      }
    }
    body = {
      model: config.model,
      messages: [
        { role: "system", content: groqSystem },
        ...groqMessages,
      ],
      temperature,
      max_completion_tokens: Math.min(2400, maxOutputTokens),
      response_format: { type: "json_object" },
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
      const attachmentText = attachments.filter(item => typeof item.textContent === "string").map(item => "\n\n[Файл: " + String(item.name || "материал").slice(0,120) + "]\n" + item.textContent.slice(0,80000)).join("").slice(0,80000);
      const safeContext = { ...input.studioContext, attachments: attachments.map(item => ({ id: item.id, name: item.name, mimeType: item.mimeType })) };
      const messages = input.messages.slice(-16).map(message => ({
        role: message?.role === "assistant" ? "assistant" : "user",
        content: String(message?.content || "").slice(0, 20000),
        attachmentText: "",
      }));
      if (messages.length) messages[messages.length - 1].attachmentText = attachmentText;
      const context = JSON.stringify(safeContext).slice(0, 180000);
      const requestedActions = Array.isArray(input.studioContext.allowedActions) ? input.studioContext.allowedActions.filter(name => ["propose_memory", "create_character", "create_characters", "update_character", "update_characters", "create_character_template", "create_note", "update_note", "create_scene", "update_scene", "create_timeline_event", "update_timeline_event"].includes(name)) : [];
      const generation = input.studioContext.generation && typeof input.studioContext.generation === "object" ? input.studioContext.generation : {};
      const systemPrompt = `Ты — Story Studio, внимательный ИИ-соавтор художественных книг и интерактивных новелл.
Режим работы: ${String(input.studioContext.mode || "coauthor")}. В режиме advisor запрещены любые действия. В режимах coauthor и executor, если автор явно просит изменить или создать материал, предложи структурированное действие из разрешённого списка; массовое обновление персонажей обязательно оформляй одним update_characters с args.updates; массовое создание нескольких персонажей обязательно оформляй одним create_characters с args.characters — массивом отдельных карточек. Любое действие остаётся предложением до подтверждения автора. Профиль: ${String(input.studioContext.profile || "literary-editor")}. Дополнительные инструкции: ${String(input.studioContext.profileInstructions || "нет")}.
Контекст книги и материалы (JSON): ${context}
Правила: отвечай на языке автора; используй контекст книги и не выдумывай факты о её каноне; явно отделяй факты от гипотез и предложений; соблюдай знания персонажей; не раскрывай читателю факты с readerDisclosure="hidden"; не используй исключённую память.
В режиме advisor только анализируй и рекомендуй, action всегда null. В режимах coauthor и executor можешь предложить безопасное действие из разрешённого автором списка, если автор явно просит изменить материал; в coauthor обязательно сначала покажи предпросмотр, не применяй ничего автоматически. Для массового изменения нескольких персонажей используй одно действие update_characters с args.updates и точными ID персонажей из полного списка выбранной книги. Для создания нескольких персонажей используй одно действие create_characters с args.characters; каждый объект — отдельная полная карточка с уникальным именем и только известными из запроса или контекста полями. Никогда не разбивай массовую просьбу на одиночное действие create_character и не ограничивайся одним персонажем, если автор явно просит нескольких. Разрешённый автором список действий: ${requestedActions.join(", ") || "нет разрешённых действий"}. Не удаляй данные. Массовое редактирование разрешено только для нескольких персонажей в пределах одной выбранной книги через одно действие update_characters с args.updates — массивом из объектов {id, name?, role?, traits?, biography?, notes?, appearance?, goals?, fears?, secrets?, customFields?}; каждый id должен точно совпадать с ID персонажа из контекста, передавай только изменяемые поля, не повторяй неизменяемые. Не изменяй персонажей из других книг. Изменения канона и альтернатив предлагай только как отдельные черновики/сцены и никогда не переноси их в канон автоматически. Для шаблона персонажа по явной просьбе автора используй create_character_template (name, description, fields: [{name,type,options?}], standardFieldLabels, hiddenStandardFields, fieldOrder, fieldTabs: [{id,name}], fieldTabAssignments: {fieldKey: tabId}); предлагай структуру без выдуманных значений и жди подтверждения. Если автор просит создать ровно одного персонажа, верни action create_character с args {name, role?, traits?, biography?, appearance?, goals?, fears?, secrets?, customFields?}; если просит двух и более — одно действие create_characters с args.characters, где каждый элемент — отдельная карточка. Не отвечай вместо действия JSON-кодом в тексте reply и не описывай создание как уже выполненное. Если автор просит создать шаблон персонажа, верни create_character_template с args {name, description?, fields:[{name,type,options?}], standardFieldLabels?, hiddenStandardFields?, fieldOrder?, fieldTabs?, fieldTabAssignments?}; fields обязательно должен быть массивом объектов, не JSON-строкой. Для пользовательских характеристик персонажа используй customFields как массив объектов {name,type,value,options?}, а не как текст с примером JSON. Если автор явно просит создать или изменить карточку/шаблон, action обязателен, если тип поддерживается и данных достаточно; при нехватке только критически важного названия/имени задай один уточняющий вопрос. Для обновления одного используй update_character (обязательный id и только изменяемые поля). customFields — массив объектов {name,type,value,options?}; type: text, longText, number, date, boolean или select. Создавай новые пользовательские поля только когда автор прямо просит добавить характеристику; при обновлении передавай только новые или изменяемые поля, не повторяй и не удаляй остальные. Для заметок используй create_note (title, text, category, kind) или update_note (обязательный id и только изменяемые поля title, text, category, kind). Для создания/изменения сцен используй create_scene или update_scene (title, body, format, chapter, status, tags; для обновления обязательно id). Для событий времени используй create_timeline_event или update_timeline_event (title, description, dateValue, datePrecision, endDateValue; для обновления обязательно id).
Верни строго один JSON-объект без Markdown: {"reply":"текст ответа","action":null}. Если нужно предложить безопасное действие, action должен иметь вид {"name":"propose_memory","args":{"content":"...","kind":"workingHypothesis","sourceDescription":"..."}}, или update_characters с args.updates для согласованного изменения нескольких персонажей, create_characters с args.characters для создания нескольких персонажей, или одно из разрешённых действий с корректными полями. Никогда не утверждай, что действие уже выполнено: оно лишь ожидает подтверждения автора.`;
      const requestedProvider = ["auto", "gemini", "groq"].includes(input.provider) ? input.provider : "auto";
      const preferred = requestedProvider === "auto" ? ["gemini", "groq"] : [requestedProvider, ...["gemini", "groq"].filter(name => name !== requestedProvider)];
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
        let parsed;
        try {
          parsed = JSON.parse(chosen.text);
        } catch {
          const candidate = chosen.text.match(/\\{[\\s\\S]*\\}/)?.[0];
          if (!candidate) throw new Error("Ответ модели не содержит JSON-объект.");
          parsed = JSON.parse(candidate);
        }
        if (!parsed || typeof parsed.reply !== "string") throw new Error("В JSON-ответе модели отсутствует поле reply.");
        const action = parsed.action && typeof parsed.action.name === "string" && parsed.action.args && typeof parsed.action.args === "object" ? parsed.action : null;
        return json({ reply: parsed.reply, action, provider: chosen.provider, model: chosen.model, fallbackUsed: chosen.provider !== requestedProvider && requestedProvider !== "auto", attempted }, 200, origin);
      } catch (error) {
        attempted.push({ provider: chosen.provider, error: error instanceof Error ? error.message : "Некорректный JSON-ответ." });
        return json({ error: `${chosen.provider}: модель вернула некорректный структурированный ответ. Повтори запрос или выбери другого провайдера.`, provider: chosen.provider, attempted }, 502, origin);
      }
    } catch (error) {
      return json({ error: error instanceof Error ? error.message : "Invalid request." }, 400, origin);
    }
  },
};
