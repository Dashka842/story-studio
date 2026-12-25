import { useEffect, useState, type ReactNode } from "react";
import { Bot, Send, Sparkles, User, RotateCcw, AlertCircle } from "lucide-react";
import type { StudioData } from "./types";

type ChatMessage = { role: "user" | "assistant"; content: string };

const starters = [
  "Помоги придумать сильный конфликт для моей истории",
  "Проведи психологический разбор персонажа",
  "Предложи неожиданный сюжетный поворот",
  "Помоги написать эмоциональную сцену",
];

// Безопасно превращаем основные элементы Markdown в React-элементы.
// Ответ ИИ остаётся обычным текстом: HTML из него никогда не исполняется.
function inlineMarkdown(value: string): ReactNode[] {
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|`[^`]+`|\*[^*]+\*|_[^_]+_)/g;
  return value.split(pattern).filter(Boolean).map((part, index) => {
    if ((part.startsWith("**") && part.endsWith("**")) || (part.startsWith("__") && part.endsWith("__"))) {
      return <strong key={index}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("~~") && part.endsWith("~~")) return <del key={index}>{part.slice(2, -2)}</del>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={index}>{part.slice(1, -1)}</code>;
    if ((part.startsWith("*") && part.endsWith("*")) || (part.startsWith("_") && part.endsWith("_"))) {
      return <em key={index}>{part.slice(1, -1)}</em>;
    }
    return part;
  });
}

function FormattedMessage({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push(<p key={`p-${blocks.length}`}>{inlineMarkdown(paragraph.join(" "))}</p>);
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list) {
      const ListTag = list.ordered ? "ol" : "ul";
      blocks.push(<ListTag key={`list-${blocks.length}`}>{list.items.map((item, i) => <li key={i}>{inlineMarkdown(item)}</li>)}</ListTag>);
      list = null;
    }
  };

  lines.forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line) { flushParagraph(); flushList(); return; }
    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    const bullet = line.match(/^[-*•]\s+(.+)$/);
    const numbered = line.match(/^\d+[.)]\s+(.+)$/);
    if (heading) {
      flushParagraph(); flushList();
      const level = heading[1].length;
      const text = inlineMarkdown(heading[2]);
      if (level === 1) blocks.push(<h3 key={blocks.length}>{text}</h3>);
      else if (level === 2) blocks.push(<h4 key={blocks.length}>{text}</h4>);
      else blocks.push(<h5 key={blocks.length}>{text}</h5>);
      return;
    }
    if (bullet || numbered) {
      flushParagraph();
      const ordered = Boolean(numbered);
      if (list && list.ordered !== ordered) flushList();
      if (!list) list = { ordered, items: [] };
      list.items.push((bullet ?? numbered)![1]);
      return;
    }
    if (/^---+$/.test(line)) { flushParagraph(); flushList(); blocks.push(<hr key={blocks.length}/>); return; }
    if (line.startsWith("> ")) {
      flushParagraph(); flushList();
      blocks.push(<blockquote key={blocks.length}>{inlineMarkdown(line.slice(2))}</blockquote>);
      return;
    }
    flushList();
    paragraph.push(line);
  });
  flushParagraph(); flushList();
  return <div className="message-markdown">{blocks}</div>;
}

export default function Assistant({ data, onDataChange }: { data: StudioData; onDataChange: (next: StudioData | ((prev: StudioData) => StudioData)) => void }) {
  const [activeId, setActiveId] = useState(data.chats[0]?.id ?? "");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pendingAction, setPendingAction] = useState<{ name: string; args: Record<string, unknown> } | null>(null);

  useEffect(() => {
    if (!data.chats.length) {
      const id = `chat-${Date.now()}`;
      onDataChange(prev => ({ ...prev, chats: [{ id, title: "Новый диалог", storyId: "", updatedAt: new Date().toISOString(), messages: [{ role: "assistant", content: "Привет! Я твой творческий помощник. Создай диалог и выбери книгу, чтобы обсуждать её материалы отдельно." }] }] }));
      setActiveId(id);
    } else if (!data.chats.some(chat => chat.id === activeId)) setActiveId(data.chats[0].id);
  }, [data.chats, activeId, onDataChange]);

  const activeChat = data.chats.find(chat => chat.id === activeId);
  const messages = activeChat?.messages ?? [];
  const aiSettings = data.aiSettings ?? { mode: "coauthor" as const, profile: "literary-editor", autoMode: true, confirmationLevel: "important" as const, contextMaterialIds: [], includeChatMemory: true, protectSpoilers: true };
  const profileOptions = [["proofreader","Корректор"],["literary-editor","Литературный редактор"],["dialogue-editor","Редактор диалогов"],["analyst","Аналитик"],["canon-keeper","Хранитель канона"],["branch-architect","Архитектор ветвлений"],["continuity-checker","Детектор противоречий"],["worldbuilder","Архитектор мира"]];

  function createChat() {
    const id = `chat-${Date.now()}-${Math.random().toString(36).slice(2,6)}`;
    onDataChange(prev => ({ ...prev, chats: [{ id, title: "Новый диалог", storyId: "", updatedAt: new Date().toISOString(), messages: [{ role: "assistant", content: "Новый диалог создан. Выбери книгу или оставь общий режим." }] }, ...prev.chats] }));
    setActiveId(id); setDraft(""); setError("");
  }

  function updateMessages(chatId: string, nextMessages: ChatMessage[], title?: string) {
    onDataChange(prev => ({ ...prev, chats: prev.chats.map(chat => chat.id === chatId ? { ...chat, messages: nextMessages, title: title || chat.title, updatedAt: new Date().toISOString() } : chat) }));
  }

  async function sendMessage(text = draft) {
    const prompt = text.trim();
    if (!prompt || busy || !activeChat) return;
    const next = [...messages, { role: "user" as const, content: prompt }];
    updateMessages(activeChat.id, next, activeChat.title === "Новый диалог" ? prompt.slice(0, 42) : undefined);
    setDraft(""); setError(""); setPendingAction(null); setBusy(true);

    const story = data.stories.find(item => item.id === activeChat.storyId);
    const selectedIds = data.aiSettings?.contextMaterialIds ?? [];
    const includeMaterial = (id: string) => selectedIds.length === 0 || selectedIds.includes(id);
    const storyUniverseId = story?.activeUniverseId ?? (data.universes ?? []).find(item => item.storyId === story?.id && item.kind === "canon")?.id;
    const studioContext = {
      selectedStory: story ? { title: story.title, genre: story.genre, description: story.description } : null,
      activeUniverseId: storyUniverseId,
      mode: aiSettings.mode, profile: aiSettings.profile, profileInstructions: aiSettings.profileInstructions,
      stories: activeChat.storyId ? data.stories.filter(item => item.id === activeChat.storyId) : data.stories,
      characters: data.characters.filter(item => (!activeChat.storyId || item.storyId === activeChat.storyId || !item.storyId) && includeMaterial(item.id) && (!storyUniverseId || !item.universeId || item.universeId === storyUniverseId)),
      notes: data.notes.filter(item => (!activeChat.storyId || item.storyId === activeChat.storyId || !item.storyId) && includeMaterial(item.id)),
      entities: (data.entities ?? []).filter(item => Boolean(activeChat.storyId) && item.storyId === activeChat.storyId && !item.archived && includeMaterial(item.id) && (!storyUniverseId || !item.universeId || item.universeId === storyUniverseId)),
      scenes: (data.scenes ?? []).filter(item => Boolean(activeChat.storyId) && item.storyId === activeChat.storyId && includeMaterial(item.id) && (!storyUniverseId || !item.universeId || item.universeId === storyUniverseId)),
      relations: (data.relations ?? []).filter(item => Boolean(activeChat.storyId) && item.storyId === activeChat.storyId && (!storyUniverseId || !item.universeId || item.universeId === storyUniverseId)),
      timelineEvents: (data.timelineEvents ?? []).filter(item => Boolean(activeChat.storyId) && item.storyId === activeChat.storyId && (!storyUniverseId || !item.universeId || item.universeId === storyUniverseId)),
      plotVariables: (data.plotVariables ?? []).filter(item => item.storyId === activeChat.storyId),
      choices: (data.choices ?? []).filter(choice => (data.scenes ?? []).some(scene => scene.id === choice.sceneId && scene.storyId === activeChat.storyId)),
      memories: (data.memories ?? []).filter(item => item.storyId === activeChat.storyId && item.status === "confirmed" && !item.excludedFromContext && !item.archivedAt && (item.kind !== "chatMemory" || (aiSettings.includeChatMemory && (!item.chatId || item.chatId === activeChat.id)))),
      knowledgeClaims: (data.knowledgeClaims ?? []).filter(item => item.storyId === activeChat.storyId && (!storyUniverseId || !item.universeId || item.universeId === storyUniverseId)).map(item => ({ ...item, spoilerProtected: Boolean(aiSettings.protectSpoilers && item.readerDisclosure === "hidden") })),
      protectSpoilers: aiSettings.protectSpoilers,
    };

    try {
      let reply = "";
      let proposedAction: { name: string; args: Record<string, unknown> } | null = null;
      if (aiSettings.apiEndpoint?.trim()) {
        const response = await fetch(aiSettings.apiEndpoint.trim(), {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ messages: next.slice(-16).map(({ role, content }) => ({ role, content })), studioContext }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "ИИ-сервер не ответил. Проверь адрес прокси и его настройки.");
        reply = typeof payload.reply === "string" ? payload.reply : "";
        proposedAction = payload.action ?? null;
      } else {
        let apiKey = "";
        try { apiKey = window.sessionStorage.getItem("story-studio-gemini-key") ?? ""; } catch { /* storage may be unavailable */ }
        if (!apiKey) throw new Error("Gemini ещё не подключён. Открой «Память и правила ИИ» → «Контекст и безопасность», добавь ключ Google AI Studio и сохрани его для этой вкладки.");
        const systemPrompt = `Ты — Story Studio, внимательный ИИ-соавтор художественных книг и интерактивных новелл.
Режим работы: ${aiSettings.mode}. Профиль: ${aiSettings.profile}. Дополнительные инструкции: ${aiSettings.profileInstructions || "нет"}.
Контекст книги и материалы (JSON): ${JSON.stringify(studioContext)}
Правила: отвечай на языке автора; используй контекст книги и не выдумывай факты о её каноне; явно отделяй факты от гипотез и предложений; соблюдай знания персонажей; не раскрывай читателю факты с readerDisclosure="hidden"; не используй исключённую память.
В режиме advisor только анализируй и рекомендуй, action всегда null. В режиме coauthor предлагай варианты и черновики, action обычно null. В режиме executor можешь предложить только безопасное действие из списка: propose_memory, create_character, update_character, create_note, update_note. Не удаляй данные, не меняй канон, не выполняй массовые действия.
Верни строго один JSON-объект без Markdown: {"reply":"текст ответа","action":null}. Если нужно предложить безопасное действие, action должен иметь вид {"name":"propose_memory","args":{"content":"...","kind":"workingHypothesis","sourceDescription":"..."}}, или одно из разрешённых действий с корректными полями. Никогда не утверждай, что действие уже выполнено: оно лишь ожидает подтверждения автора.`;
        const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: next.slice(-16).map(message => ({ role: message.role === "assistant" ? "model" : "user", parts: [{ text: message.content }] })),
            generationConfig: { temperature: 0.75, maxOutputTokens: 4096, responseMimeType: "application/json" },
          }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error?.message || `Gemini API вернул ошибку ${response.status}. Проверь ключ, доступ к модели и квоту Google AI Studio.`);
        const modelText = payload.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? "").join("") ?? "";
        if (!modelText.trim()) throw new Error("Gemini вернул пустой ответ. Возможно, запрос остановлен фильтром безопасности.");
        try {
          const parsed = JSON.parse(modelText);
          reply = typeof parsed.reply === "string" ? parsed.reply : modelText;
          proposedAction = parsed.action && typeof parsed.action.name === "string" && parsed.action.args && typeof parsed.action.args === "object" ? parsed.action : null;
        } catch { reply = modelText; }
      }
      if (!reply.trim()) throw new Error("Помощник вернул пустой ответ.");
      updateMessages(activeChat.id, [...next, { role: "assistant", content: reply }], activeChat.title === "Новый диалог" ? prompt.slice(0, 42) : undefined);
      if (proposedAction && typeof proposedAction.name === "string" && proposedAction.args && typeof proposedAction.args === "object") setPendingAction(proposedAction);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Неизвестная ошибка соединения.");
    } finally { setBusy(false); }
  }

  function applyPendingAction() {
    if (!pendingAction) return;
    if ((data.aiSettings?.mode ?? "coauthor") === "advisor") { setError("В режиме «Советник» изменения запрещены. Переключи режим, если хочешь применить предложение."); setPendingAction(null); return; }
    const { name, args } = pendingAction;
    if (!["propose_memory", "create_character", "update_character", "create_note", "update_note"].includes(name)) { setError("Это действие не входит в разрешённый список. Ничего не изменено."); setPendingAction(null); return; }
    if ((data.aiSettings?.confirmationLevel ?? "important") === "all" || name.startsWith("update_")) { if (!confirm("Подтвердить изменение материалов Story Studio?")) return; }
    const stringValue = (key: string) => typeof args[key] === "string" ? String(args[key]) : "";
    if (name === "propose_memory") {
      const content = stringValue("content").trim();
      if (!content) { setError("Предложение памяти пустое."); return; }
      const kind = (["canonFact","authorRule","workingHypothesis","chatMemory"].includes(stringValue("kind")) ? stringValue("kind") : "workingHypothesis") as NonNullable<StudioData["memories"]>[number]["kind"];
      onDataChange(prev => ({ ...prev, memories: [{ id: `memory-${Date.now()}`, storyId: activeChat?.storyId || undefined, chatId: activeChat?.id, content, kind, status: "proposed", sourceDescription: stringValue("sourceDescription") || "Предложено ИИ", entityIds: [], universeId: data.stories.find(item => item.id === activeChat?.storyId)?.activeUniverseId, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }, ...(prev.memories ?? [])],
        auditLog: [...(prev.auditLog ?? []), { id: `audit-${Date.now()}`, storyId: activeChat?.storyId || undefined, actor: "assistant", action: "ai.memory.propose", targetType: "memory", summary: "ИИ предложил новую запись памяти; ожидает подтверждения автора", createdAt: new Date().toISOString() }] }));
    } else if (name === "create_character") {
      if (!stringValue("name").trim()) { setError("Не удалось создать персонажа: не указано имя."); return; }
      onDataChange(prev => ({ ...prev, characters: [{ id: `character-${Date.now()}`, name: stringValue("name"), role: stringValue("role"), storyId: prev.stories.some(s => s.id === stringValue("storyId")) ? stringValue("storyId") : "", traits: stringValue("traits"), notes: stringValue("biography") || stringValue("notes"), appearance: stringValue("appearance"), biography: stringValue("biography") || stringValue("notes"), goals: stringValue("goals"), fears: stringValue("fears"), secrets: stringValue("secrets") }, ...prev.characters] }));
    } else if (name === "update_character") {
      const id = stringValue("id");
      if (!data.characters.some(item => item.id === id)) { setError("Не удалось найти персонажа для изменения. Ничего не сохранено."); return; }
      onDataChange(prev => ({ ...prev, characters: prev.characters.map(item => item.id === id ? { ...item, name: stringValue("name") || item.name, role: stringValue("role") || item.role, traits: stringValue("traits") || item.traits, notes: stringValue("biography") || stringValue("notes") || item.notes, appearance: args.appearance === undefined ? item.appearance : stringValue("appearance"), biography: args.biography === undefined ? item.biography : stringValue("biography"), goals: args.goals === undefined ? item.goals : stringValue("goals"), fears: args.fears === undefined ? item.fears : stringValue("fears"), secrets: args.secrets === undefined ? item.secrets : stringValue("secrets") } : item) }));
    } else if (name === "create_note") {
      if (!stringValue("title").trim()) { setError("Не удалось создать заметку: не указано название."); return; }
      onDataChange(prev => ({ ...prev, notes: [{ id: `note-${Date.now()}`, title: stringValue("title"), text: stringValue("text"), category: stringValue("category") || "Идея", storyId: prev.stories.some(s => s.id === stringValue("storyId")) ? stringValue("storyId") : "", kind: stringValue("kind") === "note" ? "note" : "idea" }, ...prev.notes] }));
    } else if (name === "update_note") {
      const id = stringValue("id");
      if (!data.notes.some(item => item.id === id)) { setError("Не удалось найти заметку для изменения. Ничего не сохранено."); return; }
      onDataChange(prev => ({ ...prev, notes: prev.notes.map(item => item.id === id ? { ...item, title: stringValue("title") || item.title, text: stringValue("text") || item.text, category: stringValue("category") || item.category, storyId: args.storyId === undefined ? item.storyId : (prev.stories.some(s => s.id === stringValue("storyId")) ? stringValue("storyId") : ""), kind: stringValue("kind") === "note" ? "note" : stringValue("kind") === "idea" ? "idea" : item.kind } : item) }));
    }
    onDataChange(prev => ({ ...prev, auditLog: [...(prev.auditLog ?? []), { id: `audit-${Date.now()}`, storyId: activeChat?.storyId || undefined, actor: "assistant", action: `ai.${name}`, targetType: "assistant-action", summary: `Автор подтвердил действие ИИ: ${name}`, createdAt: new Date().toISOString() }] }));
    setPendingAction(null);

  }

  function renameChat(id: string) {
    const chat = data.chats.find(item => item.id === id);
    const title = prompt("Название диалога", chat?.title ?? "");
    if (title?.trim()) onDataChange(prev => ({ ...prev, chats: prev.chats.map(item => item.id === id ? { ...item, title: title.trim() } : item) }));
  }
  function deleteChat(id: string) {
    const chatMemories = (data.memories ?? []).filter(item => item.chatId === id && !item.archivedAt);
    const archive = chatMemories.length ? confirm("В этом диалоге есть записи памяти. Архивировать их перед удалением чата? Нажми «Отмена», чтобы не удалять диалог.") : true;
    if (!archive || !confirm("Удалить этот диалог? Архивированная память сохранится в памяти книги.")) return;
    onDataChange(prev => ({ ...prev, chats: prev.chats.filter(item => item.id !== id),
      memories: (prev.memories ?? []).map(item => item.chatId === id ? { ...item, chatId: undefined, archivedAt: new Date().toISOString(), excludedFromContext: true, updatedAt: new Date().toISOString() } : item),
      auditLog: [...(prev.auditLog ?? []), ...(chatMemories.length ? [{ id: `audit-${Date.now()}`, storyId: data.chats.find(item => item.id === id)?.storyId || undefined, actor: "author" as const, action: "ai.chat.archive-memory", targetType: "chat", targetId: id, summary: `Архивировано записей памяти перед удалением чата: ${chatMemories.length}`, createdAt: new Date().toISOString() }] : [])] }));
    if (activeId === id) setActiveId(data.chats.find(item => item.id !== id)?.id ?? "");
  }

  return (
    <section className="assistant-page">
      <div className="assistant-heading">
        <div><div className="eyebrow">ТВОЙ ТВОРЧЕСКИЙ СОАВТОР</div><h1>ИИ-помощник</h1><p>Отдельные диалоги для разных книг и задач. Переписки сохраняются при переходе между разделами.</p></div>
        <button className="primary-button" onClick={createChat}><Sparkles size={15}/> Новый диалог</button>
      </div>
      <div className="assistant-workspace assistant-workspace-chats">
        <aside className="assistant-chat-list">
          <b>Мои диалоги</b>
          {data.chats.map(chat => <div className={`assistant-chat-entry ${chat.id === activeId ? "selected" : ""}`} key={chat.id}>
            <button className="assistant-chat-select" onClick={() => { setActiveId(chat.id); setError(""); }}>
              <strong>{chat.title}</strong><small>{data.stories.find(s => s.id === chat.storyId)?.title ?? "Общий диалог"}</small>
            </button>
            <div className="assistant-chat-actions"><button title="Переименовать" onClick={() => renameChat(chat.id)}>✎</button><button title="Удалить" onClick={() => deleteChat(chat.id)}>×</button></div>
          </div>)}
          {!data.chats.length && <p>Создай первый диалог.</p>}
        </aside>
        <div className="assistant-chat">
          <div className="assistant-chat-top"><div className="assistant-avatar"><Sparkles size={17}/></div><div><b>{activeChat?.title ?? "Диалог"}</b><span><i/> Gemini · творческий режим</span></div>
            <select aria-label="Книга для контекста" value={activeChat?.storyId ?? ""} onChange={e => activeChat && onDataChange(prev => ({ ...prev, chats: prev.chats.map(chat => chat.id === activeChat.id ? { ...chat, storyId: e.target.value } : chat) }))}>
              <option value="">Все книги / общий контекст</option>{data.stories.map(story => <option key={story.id} value={story.id}>{story.title}</option>)}
            </select>
            <select aria-label="Режим ИИ" value={aiSettings.mode} onChange={e => onDataChange(prev => ({ ...prev, aiSettings: { ...aiSettings, mode: e.target.value as typeof aiSettings.mode } }))}>
              <option value="advisor">Советник</option><option value="coauthor">Соавтор</option><option value="executor">Исполнитель</option>
            </select>
            <select aria-label="Профиль ИИ" value={aiSettings.profile} onChange={e => onDataChange(prev => ({ ...prev, aiSettings: { ...aiSettings, profile: e.target.value } }))}>
              {profileOptions.map(([value,label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="assistant-messages" aria-live="polite">
            {messages.map((message, index) => <div className={`assistant-message ${message.role === "user" ? "from-user" : "from-ai"}`} key={index}>
              <div className="message-avatar">{message.role === "user" ? <User size={15}/> : <Bot size={16}/>}</div>
              <div className="message-bubble"><span>{message.role === "user" ? "Ты" : "Помощник"}</span>{message.role === "assistant" ? <FormattedMessage content={message.content}/> : <p>{message.content}</p>}</div>
            </div>)}
            {busy && <div className="assistant-message from-ai"><div className="message-avatar"><Bot size={16}/></div><div className="message-bubble"><span>Помощник</span><p>Думаю над ответом…</p></div></div>}
          </div>
          {pendingAction && <div className="assistant-action-proposal"><div><b>Gemini предлагает изменить материалы</b><p>Ничего не будет сохранено, пока ты не подтвердишь действие.</p><pre>{JSON.stringify(pendingAction, null, 2)}</pre></div><div className="assistant-action-buttons"><button className="secondary-button" onClick={() => setPendingAction(null)}>Отклонить</button><button className="primary-button" onClick={applyPendingAction}>Применить изменение</button></div></div>}
          {error && <div className="assistant-error"><AlertCircle size={16}/><span>{error}</span></div>}
          <form className="assistant-composer" onSubmit={e => { e.preventDefault(); void sendMessage(); }}>
            <textarea value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void sendMessage(); } }} placeholder="Напиши, над чем будем работать…" rows={2} disabled={busy || !activeChat}/>
            <div className="composer-footer"><span>Enter — отправить · Shift + Enter — новая строка</span><button className="primary-button" type="submit" disabled={busy || !draft.trim() || !activeChat}><Send size={14}/> Отправить</button></div>
          </form>
        </div>
      </div>
    </section>
  );
}
