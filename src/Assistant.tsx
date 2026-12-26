import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bot, Send, Sparkles, User, RotateCcw, AlertCircle, Paperclip } from "lucide-react";
import type { CharacterTemplate, CustomEntityField, StudioData } from "./types";
import { collectContextMaterials, selectContextMaterials } from "./aiContext";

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

function normalizeCharacterCustomFields(input: unknown, existing: CustomEntityField[] = []): CustomEntityField[] {
  let parsed = input;
  if (typeof parsed === "string") { try { parsed = JSON.parse(parsed); } catch { return existing; } }
  if (!Array.isArray(parsed)) return existing;
  const validTypes = ["text","longText","number","date","boolean","select"] as const;
  const result = [...existing];
  for (const raw of parsed) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const name = typeof item.name === "string" ? item.name.trim() : "";
    if (!name) continue;
    const type = validTypes.includes(item.type as typeof validTypes[number]) ? item.type as CustomEntityField["type"] : "text";
    const options = Array.isArray(item.options) ? item.options.filter((value): value is string => typeof value === "string").slice(0,40) : undefined;
    const value = type === "boolean" ? Boolean(item.value) : type === "number" ? (typeof item.value === "number" && Number.isFinite(item.value) ? item.value : 0) : typeof item.value === "string" || typeof item.value === "number" ? item.value : "";
    const index = result.findIndex(field => field.name.trim().toLocaleLowerCase() === name.toLocaleLowerCase());
    const field: CustomEntityField = { id: index >= 0 ? result[index].id : "ai-field-" + Date.now() + "-" + result.length, name, type, value, ...(options ? {options} : {}) };
    if (index >= 0) result[index] = {...result[index],...field}; else result.push(field);
  }
  return result;
}

export default function Assistant({ data, onDataChange, storyId = null }: { data: StudioData; onDataChange: (next: StudioData | ((prev: StudioData) => StudioData)) => void; storyId?: string | null }) {
  const [activeId, setActiveId] = useState(data.chats[0]?.id ?? "");
  const [draft, setDraft] = useState("");
  const [attachedAssetIds, setAttachedAssetIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pendingAction, setPendingAction] = useState<{ name: string; args: Record<string, unknown>; proposalId?: string } | null>(null);
  const [selectedBatchCharacterIds, setSelectedBatchCharacterIds] = useState<string[]>([]);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingText, setEditingText] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [lastProvider, setLastProvider] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!data.chats.length) {
      const id = `chat-${Date.now()}`;
      onDataChange(prev => ({ ...prev, chats: [{ id, title: "Новый диалог", storyId: storyId ?? "", updatedAt: new Date().toISOString(), messages: [{ role: "assistant", content: storyId ? "Это отдельный диалог выбранной книги. Я буду учитывать только её материалы." : "Привет! Я твой творческий помощник. Создай диалог и выбери книгу, чтобы обсуждать её материалы отдельно." }] }] }));
      setActiveId(id);
    } else if (!data.chats.some(chat => chat.id === activeId)) setActiveId(data.chats[0].id);
  }, [data.chats, activeId, onDataChange, storyId]);

  const activeChat = data.chats.find(chat => chat.id === activeId);
  const activeChatStory = data.stories.find(item => item.id === activeChat?.storyId);
  const activeChatUniverseId = activeChatStory?.activeUniverseId ?? (data.universes ?? []).find(item => item.storyId === activeChatStory?.id && item.kind === "canon")?.id;
  const activeChatUniverse = (data.universes ?? []).find(item => item.id === activeChatUniverseId);
  const activeChatUniverseIds = new Set([activeChatUniverseId, activeChatUniverse?.parentUniverseId].filter((id): id is string => Boolean(id)));
  const messages = activeChat?.messages ?? [];
  useEffect(() => { messagesEndRef.current?.scrollIntoView({ behavior: busy ? "smooth" : "auto", block: "end" }); }, [messages.length, busy]);
  const baseAISettings = data.aiSettings ?? { mode: "coauthor" as const, profile: "literary-editor", autoMode: true, confirmationLevel: "important" as const, contextMaterialIds: [], includeChatMemory: true, protectSpoilers: true };
  const aiSettings = { ...baseAISettings, ...(activeChat?.storyId ? baseAISettings.storyOverrides?.[activeChat.storyId] : {}) };
  const profileOptions = [...[["general","Универсальный помощник"],["proofreader","Корректор"],["literary-editor","Литературный редактор"],["dialogue-editor","Редактор диалогов"],["scene-editor","Редактор сцен"],["analyst","Аналитик"],["canon-keeper","Хранитель канона"],["branch-architect","Архитектор ветвлений"],["character-psychologist","Психолог персонажей"],["worldbuilder","Мировед"],["continuity-checker","Детектор противоречий"],["coauthor","Соавтор"]], ...(baseAISettings.customProfiles ?? []).map(profile => [profile.id, profile.name])];
  const activeProfile = (baseAISettings.customProfiles ?? []).find(profile => profile.id === aiSettings.profile);

  function createChat() {
    const id = `chat-${Date.now()}-${Math.random().toString(36).slice(2,6)}`;
    onDataChange(prev => ({ ...prev, chats: [{ id, title: "Новый диалог", storyId: storyId ?? "", updatedAt: new Date().toISOString(), messages: [{ role: "assistant", content: storyId ? "Новый диалог этой книги. Контекст останется внутри её мастерской." : "Новый диалог создан. Выбери книгу или оставь общий режим." }] }, ...prev.chats] }));
    setActiveId(id); setDraft(""); setError("");
  }

  function updateMessages(chatId: string, nextMessages: ChatMessage[], title?: string) {
    onDataChange(prev => ({ ...prev, chats: prev.chats.map(chat => chat.id === chatId ? { ...chat, messages: nextMessages, title: title || chat.title, updatedAt: new Date().toISOString() } : chat) }));
  }

  async function sendMessage(text = draft, historyOverride?: ChatMessage[]) {
    const prompt = text.trim();
    if ((!prompt && !historyOverride) || busy || !activeChat) return;
    const next: ChatMessage[] = historyOverride ? [...historyOverride] : [...messages, { role: "user" as const, content: prompt }];
    const effectivePrompt = prompt || [...next].reverse().find(item => item.role === "user")?.content || "";
    updateMessages(activeChat.id, next, activeChat.title === "Новый диалог" ? prompt.slice(0, 42) : undefined);
    setDraft(""); setError(""); setPendingAction(null); setBusy(true);
    const controller = new AbortController();
    abortRef.current = controller;

    const story = data.stories.find(item => item.id === activeChat.storyId);
    const selectedIds = aiSettings.contextMaterialIds ?? [];
    const storyUniverseId = story?.activeUniverseId ?? (data.universes ?? []).find(item => item.storyId === story?.id && item.kind === "canon")?.id;
    const activeUniverseRecord = (data.universes ?? []).find(item => item.id === storyUniverseId && item.storyId === activeChat.storyId);
    const contextUniverseIds = new Set([storyUniverseId, activeUniverseRecord?.parentUniverseId].filter((id): id is string => Boolean(id)));
    const inContextUniverse = (item: { universeId?: string }) => !storyUniverseId || !item.universeId || contextUniverseIds.has(item.universeId);
    const bookMaterials = story ? collectContextMaterials(data, story.id, storyUniverseId) : [];
    const rankedContext = story ? selectContextMaterials(bookMaterials, effectivePrompt, selectedIds, 24) : [];
    const activeScene = (data.scenes ?? []).find(item => item.id === activeChat.activeSceneId && item.storyId === activeChat.storyId && inContextUniverse(item) && bookMaterials.some(material => material.id === item.id));
    const activeSceneMaterial = activeScene ? bookMaterials.find(item => item.id === activeScene.id) : undefined;
    const selectedContext = activeSceneMaterial && !rankedContext.some(item => item.id === activeSceneMaterial.id) ? [activeSceneMaterial, ...rankedContext].slice(0, 24) : rankedContext;
    const contextIds = new Set(selectedContext.map(item => item.id));
    const includedSceneIds = new Set(selectedContext.filter(item => item.type === "Сцена").map(item => item.id));
    const includeMaterial = (id: string) => !story || contextIds.has(id);
    const studioContext = {
      selectedStory: story ? { title: story.title, genre: story.genre, description: story.description } : null,
      activeUniverseId: storyUniverseId,
      activeScene: activeScene ? { id: activeScene.id, title: activeScene.title, chapter: activeScene.chapter, format: activeScene.format, status: activeScene.status } : null,
      mode: aiSettings.mode, profile: aiSettings.profile, profileInstructions: [activeProfile?.instructions, aiSettings.profileInstructions, "Если автор явно просит изменить существующий материал книги или создать запись, подготовь структурированное предложение действия для поддерживаемых типов. Если автор просит согласованно изменить нескольких существующих персонажей одной книги, предложи одно действие update_characters с args.updates — массивом объектов, каждый объект содержит точный id и только изменяемые поля; не создавай отдельные одиночные действия. Если автор просит создать шаблон персонажа, предложи create_character_template с названием, описанием, стандартными подписями и массивом пользовательских полей; не придумывай значения персонажа. Шаблон должен соответствовать задаче и контексту книги. Для персонажей разрешено создавать новые пользовательские поля: передавай customFields как массив объектов {name,type,value,options?}; поддерживаемые type: text, longText, number, date, boolean, select. Если автор просит создать или спроектировать шаблон персонажа, используй create_character_template с name, description, fields (массив {name,type,options?}), standardFieldLabels, hiddenStandardFields, fieldOrder, fieldTabs (массив {id,name}) и fieldTabAssignments (объект ключ поля → id вкладки). Шаблон должен задавать структуру полей, а не придумывать биографии или значения. Создавай шаблон только по явной просьбе автора; он сохраняется в выбранной книге после подтверждения. При обновлении передавай только новые/изменённые customFields; приложение объединит их с существующими по имени и сохранит остальные. Не выдумывай значения и не меняй неизвестные факты. Для изменения используй точный id из контекста. Не меняй канон без явного указания. Любое изменение сначала показывается автору в предпросмотре и применяется только после подтверждения."].filter(Boolean).join("\n\n"), allowedActions: aiSettings.mode === "advisor" ? [] : ["propose_memory", "create_character", "create_characters", "update_character", "update_characters", "create_character_template", "create_note", "update_note", "create_scene", "update_scene", "create_timeline_event", "update_timeline_event"], generation: { temperature: aiSettings.temperature ?? 0.75, maxOutputTokens: aiSettings.maxOutputTokens ?? 4096 },
      stories: activeChat.storyId ? data.stories.filter(item => item.id === activeChat.storyId) : data.stories,
      characterTemplates: (data.characterTemplates ?? []).filter(item => !activeChat.storyId || item.storyId === activeChat.storyId),
      characters: data.characters.filter(item => (activeChat.storyId ? item.storyId === activeChat.storyId : includeMaterial(item.id)) && inContextUniverse(item)),
      notes: data.notes.filter(item => (!activeChat.storyId || item.storyId === activeChat.storyId || !item.storyId) && includeMaterial(item.id)),
      entities: (data.entities ?? []).filter(item => Boolean(activeChat.storyId) && item.storyId === activeChat.storyId && !item.archived && includeMaterial(item.id) && inContextUniverse(item)),
      scenes: (data.scenes ?? []).filter(item => Boolean(activeChat.storyId) && item.storyId === activeChat.storyId && includeMaterial(item.id) && inContextUniverse(item)),
      relations: (data.relations ?? []).filter(item => Boolean(activeChat.storyId) && item.storyId === activeChat.storyId && includeMaterial(item.id) && inContextUniverse(item)),
      timelineEvents: (data.timelineEvents ?? []).filter(item => Boolean(activeChat.storyId) && item.storyId === activeChat.storyId && includeMaterial(item.id) && inContextUniverse(item)),
      plotVariables: (data.plotVariables ?? []).filter(item => item.storyId === activeChat.storyId),
      choices: (data.choices ?? []).filter(choice => includedSceneIds.has(choice.sceneId)),
      memories: (data.memories ?? []).filter(item => item.storyId === activeChat.storyId && item.status === "confirmed" && !item.excludedFromContext && !item.archivedAt && (includeMaterial(item.id) || item.kind === "chatMemory") && (item.kind !== "chatMemory" || (aiSettings.includeChatMemory && (!item.chatId || item.chatId === activeChat.id)))),
      knowledgeClaims: (data.knowledgeClaims ?? []).filter(item => item.storyId === activeChat.storyId && inContextUniverse(item)).map(item => ({ ...item, spoilerProtected: Boolean(aiSettings.protectSpoilers && item.readerDisclosure === "hidden") })),
      contextSearch: { query: effectivePrompt, strategy: selectedIds.length ? "manual-selection" : "hybrid-ranked", includedMaterialIds: selectedContext.map(item => item.id), includedMaterialCount: selectedContext.length },
      relevantMaterials: selectedContext.map(item => ({ id: item.id, type: item.type, title: item.title, excerpt: item.text.slice(0, 1200) })),
      protectSpoilers: aiSettings.protectSpoilers,
      attachments: (() => { const picked = (data.assets ?? []).filter(asset => attachedAssetIds.includes(asset.id) && (!asset.storyId || asset.storyId === activeChat.storyId)); return [...picked.filter(asset => Boolean(asset.dataUrl)).slice(0, 2), ...picked.filter(asset => Boolean(asset.textContent)).slice(0, 2)].map(asset => ({ id: asset.id, name: asset.name, mimeType: asset.mimeType, textContent: asset.textContent?.slice(0, 20000), dataUrl: asset.dataUrl })); })(),
    };

    let timedOut = false;
    const timeoutMs = Math.max(15000, Math.min(120000, Number(aiSettings.requestTimeoutMs ?? 75000)));
    const timeoutId = window.setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
    try {
      let reply = "";
      let proposedAction: { name: string; args: Record<string, unknown> } | null = null;
      const response = await fetch("https://story-studio-gemini.dashahromova842.workers.dev/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ provider: aiSettings.provider ?? "auto", messages: next.slice(-16).map(({ role, content }) => ({ role, content })), studioContext }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "ИИ-сервер не ответил. Проверь подключение Cloudflare Worker.");
      reply = typeof payload.reply === "string" ? payload.reply : "";
      if (typeof payload.provider === "string") setLastProvider(payload.provider);
      proposedAction = payload.action ?? null;
      if (!reply.trim()) throw new Error("Помощник вернул пустой ответ.");
      updateMessages(activeChat.id, [...next, { role: "assistant", content: reply }], activeChat.title === "Новый диалог" ? effectivePrompt.slice(0, 42) : undefined);
      if (proposedAction && typeof proposedAction.name === "string" && proposedAction.args && typeof proposedAction.args === "object") { const proposalId = "proposal-" + Date.now(); const labels: Record<string,string> = { propose_memory: "Предложить запись памяти", create_character: "Создать персонажа", create_characters: "Создать нескольких персонажей", update_character: "Изменить персонажа", update_characters: "Изменить нескольких персонажей", create_character_template: "Создать шаблон персонажа", create_note: "Создать заметку", update_note: "Изменить заметку", create_scene: "Создать сцену", update_scene: "Изменить сцену", create_timeline_event: "Создать событие хронологии", update_timeline_event: "Изменить событие хронологии" }; onDataChange(prev => ({ ...prev, aiActionHistory: [{ id: proposalId, storyId: activeChat.storyId || undefined, chatId: activeChat.id, name: proposedAction!.name, args: proposedAction!.args, status: "proposed", createdAt: new Date().toISOString(), summary: labels[proposedAction!.name] ?? proposedAction!.name }, ...(prev.aiActionHistory ?? [])] })); setPendingAction({ ...proposedAction, proposalId }); setSelectedBatchCharacterIds((proposedAction.name === "update_characters" && Array.isArray(proposedAction.args.updates) ? proposedAction.args.updates.map((item: { id?: string }) => String(item.id ?? "")).filter(Boolean) : proposedAction.name === "create_characters" && Array.isArray(proposedAction.args.characters) ? proposedAction.args.characters.map((_, index: number) => String(index)) : [])); }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setError(timedOut ? `ИИ не ответил за ${Math.round(timeoutMs / 1000)} секунд. Твоё сообщение сохранено — можно повторить запрос.` : "Генерация остановлена. Твоё сообщение сохранено.");
      } else {
        setError(err instanceof Error ? err.message : "Неизвестная ошибка соединения. Твоё сообщение сохранено.");
      }
    } finally { window.clearTimeout(timeoutId); if (abortRef.current === controller) abortRef.current = null; setBusy(false); }
  }


  function stopGeneration() { abortRef.current?.abort(); }
  function retryLastRequest() {
    if (busy || !activeChat) return;
    const lastUserIndex = messages.map(item => item.role).lastIndexOf("user");
    if (lastUserIndex < 0) return;
    void sendMessage("", messages.slice(0, lastUserIndex + 1));
  }
  function regenerateAnswer(index: number) {
    if (busy || !activeChat || messages[index]?.role !== "assistant") return;
    const history = messages.slice(0, index);
    if (!history.some(item => item.role === "user")) return;
    void sendMessage("", history);
  }
  function beginEdit(index: number) {
    if (busy || messages[index]?.role !== "user") return;
    setEditingIndex(index); setEditingText(messages[index].content);
  }
  function submitEdit() {
    if (editingIndex === null || !editingText.trim() || busy) return;
    const revised = editingText.trim();
    // Replace the edited prompt in this chat; do not silently create a new chat.
    const history: ChatMessage[] = [...messages.slice(0, editingIndex), { role: "user", content: revised }];
    setEditingIndex(null); setEditingText("");
    void sendMessage("", history);
  }
  async function copyMessage(content: string) {
    try { await navigator.clipboard.writeText(content); }
    catch { setError("Не удалось скопировать сообщение. Проверь разрешение браузера."); }
  }

  function rejectPendingAction() {
    if (!pendingAction) return;
    if (pendingAction.proposalId) onDataChange(prev => ({ ...prev, aiActionHistory: (prev.aiActionHistory ?? []).map(item => item.id === pendingAction.proposalId ? { ...item, args: pendingAction.args, status: "rejected", reviewedAt: new Date().toISOString() } : item) }));
    setSelectedBatchCharacterIds([]);
    if (activeChat) updateMessages(activeChat.id, [...messages, { role: "assistant", content: "Предложение изменений отклонено. Материалы книги не менялись." }]);
    setPendingAction(null);
  }

  function applyPendingAction() {
    if (!pendingAction) return;
    if ((data.aiSettings?.mode ?? "coauthor") === "advisor") { setError("В режиме «Советник» изменения запрещены. Переключи режим, если хочешь применить предложение."); setPendingAction(null); return; }
    const { name, args } = pendingAction;
    if (!["propose_memory", "create_character", "create_characters", "update_character", "update_characters", "create_character_template", "create_note", "update_note", "create_scene", "update_scene", "create_timeline_event", "update_timeline_event"].includes(name)) { setError("Это действие не входит в разрешённый список. Ничего не изменено."); setPendingAction(null); return; }
    if ((data.aiSettings?.confirmationLevel ?? "important") === "all" || name.startsWith("update_")) { if (!confirm("Подтвердить изменение материалов Story Studio?")) return; }
    const stringValue = (key: string) => typeof args[key] === "string" ? String(args[key]) : "";
    const parseJsonValue = (value: unknown, label: string): unknown => {
      if (typeof value !== "string") return value;
      try { return JSON.parse(value); }
      catch { throw new Error("Не удалось прочитать поле «" + label + "». Проверь JSON в предпросмотре; изменения не применены."); }
    };
    try {
      if (name === "create_character" || name === "update_character") {
        if (args.customFields !== undefined) {
          args.customFields = parseJsonValue(args.customFields, "Пользовательские поля");
          if (!Array.isArray(args.customFields)) throw new Error("Пользовательские поля должны быть JSON-массивом.");
        }
      }
      if (name === "create_characters" && Array.isArray(args.characters)) {
        args.characters = args.characters.map((raw, index) => {
          if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
          const item = { ...(raw as Record<string, unknown>) };
          if (item.customFields !== undefined) {
            item.customFields = parseJsonValue(item.customFields, "Пользовательские поля персонажа " + (index + 1));
            if (!Array.isArray(item.customFields)) throw new Error("Пользовательские поля персонажа " + (index + 1) + " должны быть JSON-массивом.");
          }
          return item;
        });
      }
      if (name === "update_characters" && Array.isArray(args.updates)) {
        args.updates = args.updates.map((raw, index) => {
          if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
          const item = { ...(raw as Record<string, unknown>) };
          if (item.customFields !== undefined) {
            item.customFields = parseJsonValue(item.customFields, "Пользовательские поля персонажа " + (index + 1));
            if (!Array.isArray(item.customFields)) throw new Error("Пользовательские поля персонажа " + (index + 1) + " должны быть JSON-массивом.");
          }
          return item;
        });
      }
      if (name === "create_character_template") {
        for (const key of ["fields", "fieldTabs", "fieldOrder", "hiddenStandardFields"]) {
          if (args[key] !== undefined) args[key] = parseJsonValue(args[key], key);
        }
        for (const key of ["standardFieldLabels", "fieldTabAssignments"]) {
          if (args[key] !== undefined) args[key] = parseJsonValue(args[key], key);
        }
        if (args.fields !== undefined && !Array.isArray(args.fields)) throw new Error("Список полей шаблона должен быть JSON-массивом.");
        if (args.fieldTabs !== undefined && !Array.isArray(args.fieldTabs)) throw new Error("Вкладки шаблона должны быть JSON-массивом.");
        if (args.standardFieldLabels !== undefined && (typeof args.standardFieldLabels !== "object" || args.standardFieldLabels === null || Array.isArray(args.standardFieldLabels))) throw new Error("Подписи стандартных полей должны быть JSON-объектом.");
        if (args.fieldTabAssignments !== undefined && (typeof args.fieldTabAssignments !== "object" || args.fieldTabAssignments === null || Array.isArray(args.fieldTabAssignments))) throw new Error("Распределение полей по вкладкам должно быть JSON-объектом.");
      }
    } catch (parseError) {
      setError(parseError instanceof Error ? parseError.message : "Не удалось разобрать структурированные поля. Изменения не применены.");
      return;
    }
    const createdId = "ai-record-" + Date.now();
    const activeStoryForAction = data.stories.find(item => item.id === activeChat?.storyId);
    const activeUniverseForAction = (data.universes ?? []).find(item => item.id === activeStoryForAction?.activeUniverseId);
    const isInheritedCanonRecord = (record: { universeId?: string }) => activeUniverseForAction?.kind === "alternate" && record.universeId !== activeUniverseForAction.id;
    let undoMeta: Record<string, unknown> = {};
    if (name === "propose_memory") {
      const content = stringValue("content").trim();
      if (!content) { setError("Предложение памяти пустое."); return; }
      const kind = (["canonFact","authorRule","workingHypothesis","chatMemory"].includes(stringValue("kind")) ? stringValue("kind") : "workingHypothesis") as NonNullable<StudioData["memories"]>[number]["kind"];
      undoMeta = { targetCollection: "memories", createdRecordId: createdId };
      onDataChange(prev => ({ ...prev, memories: [{ id: createdId, storyId: activeChat?.storyId || undefined, chatId: activeChat?.id, content, kind, status: "proposed", sourceDescription: stringValue("sourceDescription") || "Предложено ИИ", entityIds: [], universeId: data.stories.find(item => item.id === activeChat?.storyId)?.activeUniverseId, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }, ...(prev.memories ?? [])],
        auditLog: [...(prev.auditLog ?? []), { id: `audit-${Date.now()}`, storyId: activeChat?.storyId || undefined, actor: "assistant", action: "ai.memory.propose", targetType: "memory", summary: "ИИ предложил новую запись памяти; ожидает подтверждения автора", createdAt: new Date().toISOString() }] }));
    } else if (name === "create_character") {
      if (!stringValue("name").trim()) { setError("Не удалось создать персонажа: не указано имя."); return; }
      undoMeta = { targetCollection: "characters", createdRecordId: createdId };
      onDataChange(prev => ({ ...prev, characters: [{ id: createdId, name: stringValue("name"), role: stringValue("role"), universeId: activeStoryForAction?.activeUniverseId, storyId: prev.stories.some(s => s.id === stringValue("storyId")) ? stringValue("storyId") : activeChat?.storyId ?? "", traits: stringValue("traits"), notes: stringValue("biography") || stringValue("notes"), appearance: stringValue("appearance"), biography: stringValue("biography") || stringValue("notes"), goals: stringValue("goals"), fears: stringValue("fears"), secrets: stringValue("secrets"), customFields: normalizeCharacterCustomFields(args.customFields) }, ...prev.characters] }));
    } else if (name === "create_characters") {
      const rawCharacters = Array.isArray(args.characters) ? args.characters : [];
      const selected = rawCharacters.filter((_, index) => selectedBatchCharacterIds.includes(String(index)));
      if (!selected.length) { setError("Выбери хотя бы одного персонажа для создания."); return; }
      if (!activeChat?.storyId) { setError("Для массового создания выбери конкретную книгу в заголовке чата."); return; }
      if (selected.some(item => !item || typeof item !== "object" || Array.isArray(item))) { setError("Предложение содержит некорректную карточку. Ничего не создано."); return; }
      const allowedFields = new Set(["name","role","traits","biography","notes","appearance","goals","fears","secrets","customFields"]);
      const created: StudioData["characters"] = [];
      for (const raw of selected) {
        const item = raw as Record<string, unknown>;
        if (Object.keys(item).some(key => !allowedFields.has(key)) || typeof item.name !== "string" || !item.name.trim()) { setError("У каждого нового персонажа должно быть имя, а поля должны быть поддерживаемыми. Ничего не создано."); return; }
        if (["role","traits","biography","notes","appearance","goals","fears","secrets"].some(key => item[key] !== undefined && typeof item[key] !== "string")) { setError("Текстовые поля новых персонажей должны содержать текст. Ничего не создано."); return; }
        let customFields: CustomEntityField[] = [];
        if (item.customFields !== undefined) {
          let parsed = item.customFields;
          if (typeof parsed === "string") { try { parsed = JSON.parse(parsed); } catch { setError("Не удалось прочитать пользовательские поля одного из персонажей. Ничего не создано."); return; } }
          if (!Array.isArray(parsed)) { setError("Пользовательские поля должны быть массивом. Ничего не создано."); return; }
          customFields = normalizeCharacterCustomFields(parsed);
        }
        const id = "ai-record-" + Date.now() + "-" + created.length;
        const biography = typeof item.biography === "string" ? item.biography : typeof item.notes === "string" ? item.notes : "";
        created.push({ id, name: item.name.trim(), role: typeof item.role === "string" ? item.role : "", traits: typeof item.traits === "string" ? item.traits : "", notes: biography, biography, appearance: typeof item.appearance === "string" ? item.appearance : "", goals: typeof item.goals === "string" ? item.goals : "", fears: typeof item.fears === "string" ? item.fears : "", secrets: typeof item.secrets === "string" ? item.secrets : "", customFields, storyId: activeChat.storyId, universeId: activeStoryForAction?.activeUniverseId });
      }
      if (created.length !== selected.length) { setError("Не все карточки прошли проверку. Ничего не создано."); return; }
      undoMeta = { targetCollection: "characters", createdRecordId: created.map(item => item.id).join(",") };
      onDataChange(prev => ({ ...prev, characters: [...created, ...prev.characters] }));
    } else if (name === "update_character") {
      const id = stringValue("id");
      const before = data.characters.find(item => item.id === id);
      if (!before) { setError("Не удалось найти персонажа для изменения. Ничего не сохранено."); return; }
      if (isInheritedCanonRecord(before)) { setError("Этот персонаж наследуется из канона. Создай override в редакторе альтернативы, чтобы ИИ не изменил каноническую версию."); return; }
      const after = { ...before, name: stringValue("name") || before.name, role: stringValue("role") || before.role, traits: stringValue("traits") || before.traits, notes: stringValue("biography") || stringValue("notes") || before.notes, appearance: args.appearance === undefined ? before.appearance : stringValue("appearance"), biography: args.biography === undefined ? before.biography : stringValue("biography"), goals: args.goals === undefined ? before.goals : stringValue("goals"), fears: args.fears === undefined ? before.fears : stringValue("fears"), secrets: args.secrets === undefined ? before.secrets : stringValue("secrets"), customFields: args.customFields === undefined ? before.customFields : normalizeCharacterCustomFields(args.customFields, before.customFields ?? []) };
      undoMeta = { targetCollection: "characters", targetId: id, beforeSnapshot: before, afterSnapshot: after };
      onDataChange(prev => ({ ...prev, characters: prev.characters.map(item => item.id === id ? after : item) }));
    } else if (name === "update_characters") {
      const rawUpdates = Array.isArray(args.updates) ? args.updates : [];
      const updates = rawUpdates.filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object" && !Array.isArray(item)) && selectedBatchCharacterIds.includes(String((item as Record<string, unknown>).id ?? "")));
      if (!updates.length) { setError("Выбери хотя бы одного персонажа для изменения."); return; }
      if (!activeChat?.storyId) { setError("Для массового редактирования выбери конкретную книгу в заголовке чата."); return; }
      const allowedFields = new Set(["name","role","traits","notes","biography","appearance","goals","fears","secrets","customFields"]);
      const seenIds = new Set<string>();
      const changes: Array<{ before: typeof data.characters[number]; after: typeof data.characters[number] }> = [];
      for (const update of updates) {
        const id = typeof update.id === "string" ? update.id : "";
        if (!id || seenIds.has(id)) { setError("В предложении есть пустой или повторяющийся ID персонажа. Ничего не изменено."); return; }
        seenIds.add(id);
        if (Object.keys(update).some(key => key !== "id" && !allowedFields.has(key))) { setError("Предложение содержит неподдерживаемые поля. Ничего не изменено."); return; }
        const before = data.characters.find(item => item.id === id && item.storyId === activeChat.storyId);
        if (!before) { setError("Один из персонажей не найден в выбранной книге. Ничего не изменено."); return; }
        if (isInheritedCanonRecord(before)) { setError(`Персонаж «${before.name}» наследуется из канона. Создай его версию в текущей альтернативе перед изменением.`); return; }
        const after = { ...before };
        for (const field of allowedFields) {
          if (!Object.prototype.hasOwnProperty.call(update, field)) continue;
          const value = update[field];
          if (field === "customFields") {
            let parsed = value;
            if (typeof parsed === "string") { try { parsed = JSON.parse(parsed); } catch { setError(`Не удалось прочитать пользовательские поля персонажа «${before.name}».`); return; } }
            if (!Array.isArray(parsed)) { setError(`Пользовательские поля персонажа «${before.name}» должны быть массивом.`); return; }
            after.customFields = normalizeCharacterCustomFields(parsed, before.customFields ?? []);
          } else if (typeof value === "string") {
            if (field === "biography") { after.biography = value; after.notes = value; }
            else if (field === "notes") after.notes = value;
            else (after as unknown as Record<string, unknown>)[field] = value;
          } else {
            setError(`Поле «${field}» персонажа «${before.name}» должно быть текстом.`);
            return;
          }
        }
        changes.push({ before, after });
      }
      if (!changes.length) { setError("Не удалось подготовить ни одного изменения."); return; }
      undoMeta = { targetCollection: "characters", targetId: changes.map(item => item.before.id).join(","), beforeSnapshot: changes.map(item => item.before), afterSnapshot: changes.map(item => item.after) };
      onDataChange(prev => ({ ...prev, characters: prev.characters.map(item => changes.find(change => change.before.id === item.id)?.after ?? item) }));
    } else if (name === "create_character_template") {
      const templateName = stringValue("name").trim();
      if (!templateName) { setError("Для шаблона персонажа нужно название."); return; }
      const rawFields = Array.isArray(args.fields) ? args.fields : [];
      const allowedTypes = ["text","longText","number","date","boolean","select"];
      const fields = rawFields.filter((field): field is Record<string,unknown> => Boolean(field && typeof field === "object")).map((field,index) => ({
        id: typeof field.id === "string" && field.id ? field.id : "ai-template-field-" + index,
        name: typeof field.name === "string" ? field.name.trim() : "",
        type: allowedTypes.includes(String(field.type)) ? String(field.type) as CustomEntityField["type"] : "text",
        options: Array.isArray(field.options) ? field.options.filter((value): value is string => typeof value === "string").slice(0,40) : undefined
      })).filter(field => field.name).slice(0,60);
      if (!fields.length && !args.standardFieldLabels) { setError("ИИ не предложил ни одного поля для шаблона."); return; }
      const fieldTabs = Array.isArray(args.fieldTabs) ? args.fieldTabs.filter((tab): tab is Record<string,unknown> => Boolean(tab && typeof tab === "object")).map((tab,index) => ({ id: typeof tab.id === "string" && tab.id ? tab.id : "ai-tab-"+index, name: typeof tab.name === "string" ? tab.name.trim() : "" })).filter(tab => tab.name).slice(0,20) : [];
      const validTabIds = new Set(fieldTabs.map(tab => tab.id));
      const validFieldKeys = new Set(["appearance","traits","biography","goals","fears","secrets", ...fields.map(field => "custom:"+field.id)]);
      const fieldTabAssignments = args.fieldTabAssignments && typeof args.fieldTabAssignments === "object" ? Object.fromEntries(Object.entries(args.fieldTabAssignments as Record<string,unknown>).filter((entry): entry is [string,string] => typeof entry[1] === "string" && validTabIds.has(entry[1]) && validFieldKeys.has(entry[0]))) : undefined;
      const template: CharacterTemplate = { id: createdId, storyId: activeChat?.storyId ?? "", name: templateName, description: stringValue("description"), fields, standardFieldLabels: args.standardFieldLabels && typeof args.standardFieldLabels === "object" ? args.standardFieldLabels as Record<string,string> : {}, hiddenStandardFields: Array.isArray(args.hiddenStandardFields) ? args.hiddenStandardFields.filter((value): value is string => typeof value === "string" && ["appearance","traits","biography","goals","fears","secrets"].includes(value)) : [], fieldOrder: Array.isArray(args.fieldOrder) ? args.fieldOrder.filter((value): value is string => typeof value === "string" && (validFieldKeys.has(value))) : [], fieldTabs, fieldTabAssignments };
      undoMeta = { targetCollection: "characterTemplates", createdRecordId: createdId };
      onDataChange(prev => ({ ...prev, characterTemplates: [...(prev.characterTemplates ?? []).filter(item => !(item.storyId === template.storyId && item.name.toLocaleLowerCase() === template.name.toLocaleLowerCase())), template] }));
    } else if (name === "create_note") {
      if (!stringValue("title").trim()) { setError("Не удалось создать заметку: не указано название."); return; }
      undoMeta = { targetCollection: "notes", createdRecordId: createdId };
      onDataChange(prev => ({ ...prev, notes: [{ id: createdId, title: stringValue("title"), text: stringValue("text"), category: stringValue("category") || "Идея", storyId: prev.stories.some(s => s.id === stringValue("storyId")) ? stringValue("storyId") : "", kind: stringValue("kind") === "note" ? "note" : "idea" }, ...prev.notes] }));
    } else if (name === "create_scene") {
      if (!stringValue("title").trim()) { setError("Для новой сцены нужно название."); return; }
      undoMeta = { targetCollection: "scenes", createdRecordId: createdId };
      onDataChange(prev => ({ ...prev, scenes: [{ id: createdId, storyId: activeChat?.storyId ?? "", universeId: prev.stories.find(item => item.id === activeChat?.storyId)?.activeUniverseId, title: stringValue("title"), body: stringValue("body"), format: ["prose","script","interactive"].includes(stringValue("format")) ? stringValue("format") as "prose" | "script" | "interactive" : "prose", chapter: stringValue("chapter"), order: Math.max(0,...(prev.scenes ?? []).filter(item => item.storyId === activeChat?.storyId).map(item => item.order)) + 1, status: "draft", tags: Array.isArray(args.tags) ? args.tags.filter((tag): tag is string => typeof tag === "string") : [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }, ...(prev.scenes ?? [])] }));
    } else if (name === "update_scene") {
      const id = stringValue("id");
      const before = (data.scenes ?? []).find(item => item.id === id && item.storyId === activeChat?.storyId);
      if (!before) { setError("Не удалось найти сцену для изменения."); return; }
      if (isInheritedCanonRecord(before)) { setError("Эта сцена наследуется из канона. Сначала создай отдельную версию сцены в текущей альтернативе."); return; }
      const after = { ...before, title: stringValue("title") || before.title, body: args.body === undefined ? before.body : stringValue("body"), format: ["prose","script","interactive"].includes(stringValue("format")) ? stringValue("format") as "prose" | "script" | "interactive" : before.format, chapter: args.chapter === undefined ? before.chapter : stringValue("chapter"), tags: Array.isArray(args.tags) ? args.tags.filter((tag): tag is string => typeof tag === "string") : before.tags, updatedAt: new Date().toISOString() };
      undoMeta = { targetCollection: "scenes", targetId: id, beforeSnapshot: before, afterSnapshot: after };
      onDataChange(prev => ({ ...prev, scenes: (prev.scenes ?? []).map(item => item.id === id ? after : item) }));
    } else if (name === "create_timeline_event") {
      if (!stringValue("title").trim()) { setError("Для события хронологии нужно название."); return; }
      undoMeta = { targetCollection: "timelineEvents", createdRecordId: createdId };
      onDataChange(prev => ({ ...prev, timelineEvents: [{ id: createdId, storyId: activeChat?.storyId ?? "", universeId: prev.stories.find(item => item.id === activeChat?.storyId)?.activeUniverseId, title: stringValue("title"), description: stringValue("description"), dateValue: stringValue("dateValue"), datePrecision: ["exact","approximate","unknown","range"].includes(stringValue("datePrecision")) ? stringValue("datePrecision") as "exact" | "approximate" | "unknown" | "range" : "unknown", endDateValue: stringValue("endDateValue"), participantEntityIds: [] }, ...(prev.timelineEvents ?? [])] }));
    } else if (name === "update_timeline_event") {
      const id = stringValue("id");
      const before = (data.timelineEvents ?? []).find(item => item.id === id && item.storyId === activeChat?.storyId);
      if (!before) { setError("Не удалось найти событие хронологии для изменения."); return; }
      if (isInheritedCanonRecord(before)) { setError("Это событие наследуется из канона. Сначала создай override события в текущей альтернативе."); return; }
      const after = { ...before, title: stringValue("title") || before.title, description: args.description === undefined ? before.description : stringValue("description"), dateValue: args.dateValue === undefined ? before.dateValue : stringValue("dateValue"), datePrecision: ["exact","approximate","unknown","range"].includes(stringValue("datePrecision")) ? stringValue("datePrecision") as "exact" | "approximate" | "unknown" | "range" : before.datePrecision, endDateValue: args.endDateValue === undefined ? before.endDateValue : stringValue("endDateValue") };
      undoMeta = { targetCollection: "timelineEvents", targetId: id, beforeSnapshot: before, afterSnapshot: after };
      onDataChange(prev => ({ ...prev, timelineEvents: (prev.timelineEvents ?? []).map(item => item.id === id ? after : item) }));
    } else if (name === "update_note") {
      const id = stringValue("id");
      const before = data.notes.find(item => item.id === id);
      if (!before) { setError("Не удалось найти заметку для изменения. Ничего не сохранено."); return; }
      const after = { ...before, title: stringValue("title") || before.title, text: stringValue("text") || before.text, category: stringValue("category") || before.category, storyId: args.storyId === undefined ? before.storyId : (data.stories.some(story => story.id === stringValue("storyId")) ? stringValue("storyId") : ""), kind: stringValue("kind") === "note" ? "note" as const : stringValue("kind") === "idea" ? "idea" as const : before.kind };
      undoMeta = { targetCollection: "notes", targetId: id, beforeSnapshot: before, afterSnapshot: after };
      onDataChange(prev => ({ ...prev, notes: prev.notes.map(item => item.id === id ? after : item) }));
    }
    onDataChange(prev => ({ ...prev, auditLog: [...(prev.auditLog ?? []), { id: `audit-${Date.now()}`, storyId: activeChat?.storyId || undefined, actor: "assistant", action: `ai.${name}`, targetType: "assistant-action", summary: `Автор подтвердил действие ИИ: ${name}`, createdAt: new Date().toISOString() }] }));
    if (pendingAction.proposalId) onDataChange(prev => ({ ...prev, aiActionHistory: (prev.aiActionHistory ?? []).map(item => item.id === pendingAction.proposalId ? { ...item, args: pendingAction.args, ...undoMeta, status: "approved", reviewedAt: new Date().toISOString() } : item) }));
    if (activeChat) updateMessages(activeChat.id, [...messages, { role: "assistant", content: name === "propose_memory" ? "Предложение памяти добавлено в раздел памяти и ожидает отдельного подтверждения. Остальные материалы не менялись." : name === "create_characters" ? `Создано персонажей: ${selectedBatchCharacterIds.length}.` : name === "update_characters" ? `Изменения применены к ${selectedBatchCharacterIds.length} персонажам. Проверь их карточки и связи в книге.` : "Изменения применены: " + name + ". Проверь обновлённую запись в соответствующем разделе книги." }]);
    setSelectedBatchCharacterIds([]);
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
          <div className="assistant-chat-top"><div className="assistant-avatar"><Sparkles size={17}/></div><div><b>{activeChat?.title ?? "Диалог"}</b><span><i/> {lastProvider ? ({ gemini: "Gemini", groq: "Groq" } as Record<string,string>)[lastProvider] ?? lastProvider : ({ auto: "Автовыбор ИИ", gemini: "Gemini", groq: "Groq" } as Record<string,string>)[aiSettings.provider ?? "auto"]} · творческий режим</span></div>
            <select aria-label="Книга для контекста" value={activeChat?.storyId ?? ""} onChange={e => activeChat && onDataChange(prev => ({ ...prev, chats: prev.chats.map(chat => chat.id === activeChat.id ? { ...chat, storyId: e.target.value } : chat) }))}>
              <option value="">Все книги / общий контекст</option>{data.stories.map(story => <option key={story.id} value={story.id}>{story.title}</option>)}
            </select>
            {activeChat?.storyId && <select aria-label="Активная сцена" value={activeChat.activeSceneId ?? ""} onChange={e => activeChat && onDataChange(prev => ({ ...prev, chats: prev.chats.map(chat => chat.id === activeChat.id ? { ...chat, activeSceneId: e.target.value || undefined } : chat) }))}>
              <option value="">Без активной сцены</option>{(data.scenes ?? []).filter(scene => scene.storyId === activeChat.storyId && (!scene.universeId || activeChatUniverseIds.has(scene.universeId))).map(scene => <option key={scene.id} value={scene.id}>{scene.chapter ? scene.chapter + " · " : ""}{scene.title}</option>)}
            </select>}
            <button className={`assistant-settings-trigger ${settingsOpen ? "active" : ""}`} onClick={() => setSettingsOpen(value => !value)} aria-expanded={settingsOpen}><Sparkles size={14}/> Настройки ИИ</button>
          </div>
          <div className="writer-tool-strip" aria-label="Инструменты писателя">
            <span>Быстрые инструменты</span>
            <button type="button" onClick={() => setDraft("Продолжи текущую сцену, сохранив авторский стиль, характеры, канон и причинно-следственную логику. Сначала коротко обозначь, что учитываешь, затем напиши продолжение.")}>Продолжить сцену</button>
            <button type="button" onClick={() => setDraft("Отредактируй следующий текст как литературный редактор: улучши ритм, ясность, выразительность и естественность диалогов. Сохрани мой голос и смысл. Покажи отредактированный вариант и кратко объясни ключевые изменения.")}>Литературная правка</button>
            <button type="button" onClick={() => setDraft("Проанализируй сцену по драматургии: цель персонажа, конфликт, ставки, поворот, темп, эмоциональная динамика и функция в сюжете. Отдели реальные проблемы от субъективных рекомендаций.")}>Разбор сцены</button>
            <button type="button" onClick={() => setDraft("Проверь текст и контекст книги на сюжетные дыры, противоречия канону, мотивации персонажей, хронологии и их знаниям. Для каждой находки укажи источник и степень уверенности; не выдумывай факты.")}>Проверка логики</button>
            <button type="button" onClick={() => setDraft("Предложи три существенно разных варианта развития текущей сцены или сюжетной линии. Для каждого опиши драматический эффект, последствия для персонажей и возможные риски для канона.")}>Варианты сюжета</button>
            <button type="button" onClick={() => setDraft("Напиши эмоционально насыщенную сцену с подтекстом и индивидуальными голосами персонажей. Учитывай их цели, страхи, отношения и то, что каждый из них знает или ошибочно предполагает.")}>Эмоциональная сцена</button>
          </div>
          {settingsOpen && <div className="assistant-settings-panel">
            <label>Режим работы<select value={aiSettings.mode} onChange={e => onDataChange(prev => ({ ...prev, aiSettings: { ...aiSettings, mode: e.target.value as typeof aiSettings.mode } }))}><option value="advisor">Советник</option><option value="coauthor">Соавтор</option><option value="executor">Исполнитель</option></select></label>
            <label>ИИ-провайдер<select value={["auto", "gemini", "groq"].includes(aiSettings.provider ?? "auto") ? aiSettings.provider ?? "auto" : "auto"} onChange={e => onDataChange(prev => ({ ...prev, aiSettings: { ...aiSettings, provider: e.target.value as "auto" | "gemini" | "groq" } }))}><option value="auto">Автоматический выбор с резервом</option><option value="gemini">Google Gemini</option><option value="groq">Groq</option></select></label>
            <small>В автоматическом режиме Story Studio попробует доступные провайдеры по очереди, если выбранный сервис перегружен или временно недоступен.</small>
            <label>Профиль<select value={aiSettings.profile} onChange={e => onDataChange(prev => ({ ...prev, aiSettings: { ...aiSettings, profile: e.target.value } }))}>{profileOptions.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <p>Дополнительные инструкции, память и состав контекста настраиваются в разделе «Память и поведение ИИ».</p>
          </div>}
          <div className="assistant-messages" aria-live="polite">
            {messages.map((message, index) => <div className={`assistant-message ${message.role === "user" ? "from-user" : "from-ai"}`} key={index}>
              <div className="message-avatar">{message.role === "user" ? <User size={15}/> : <Bot size={16}/>}</div>
              <div className="message-content-wrap"><div className="message-bubble"><span>{message.role === "user" ? "Ты" : "Помощник"}</span>{message.role === "assistant" ? <FormattedMessage content={message.content}/> : editingIndex === index ? <textarea className="assistant-edit-input" value={editingText} onChange={e => setEditingText(e.target.value)} rows={Math.min(10, Math.max(3, editingText.split("\n").length))}/> : <p>{message.content}</p>}</div>
                <div className="assistant-message-tools">
                  {message.role === "user" && editingIndex === index ? <><button onClick={submitEdit} disabled={!editingText.trim()}>Отправить изменённое</button><button onClick={() => setEditingIndex(null)}>Отмена</button></> : <><button title="Копировать" onClick={() => void copyMessage(message.content)}>Копировать</button>{message.role === "user" && <button title="Редактировать и продолжить с этого места" onClick={() => beginEdit(index)}>Изменить</button>}{message.role === "assistant" && <button title="Сгенерировать другой ответ" onClick={() => regenerateAnswer(index)}>Повторить ответ</button>}</>}
                </div>
              </div>
            </div>)}
            {busy && <div className="assistant-message from-ai"><div className="message-avatar"><Bot size={16}/></div><div className="message-bubble"><span>Помощник</span><p className="typing-dots">Готовит ответ…</p></div></div>}
            <div ref={messagesEndRef}/>
          </div>
          {pendingAction && <div className="assistant-action-overlay">
            <section className="assistant-action-dialog" role="dialog" aria-modal="true" aria-labelledby="assistant-action-title">
              <header className="assistant-action-dialog-header">
                <div><span className="eyebrow">ПРОВЕРКА ПЕРЕД ИЗМЕНЕНИЕМ</span><h2 id="assistant-action-title">Предложение ИИ</h2></div>
                <button type="button" className="assistant-action-close" onClick={rejectPendingAction} aria-label="Отклонить предложение">×</button>
              </header>
              <p className="assistant-action-dialog-intro">Ниже показано, что именно ИИ хочет изменить. Слева — текущее содержимое, справа — новая версия. Можешь отредактировать её. Пока не нажмёшь «Применить», книга не изменится.</p>
              <div className="assistant-action-dialog-body">
                {(pendingAction.name === "update_characters" && Array.isArray(pendingAction.args.updates)) || (pendingAction.name === "create_characters" && Array.isArray(pendingAction.args.characters)) ? (pendingAction.name === "update_characters" ? pendingAction.args.updates as Record<string, unknown>[] : pendingAction.args.characters as Record<string, unknown>[]).map((rawUpdate, index) => {
                  const update = rawUpdate as Record<string, unknown>;
                  const character = pendingAction.name === "update_characters" ? data.characters.find(item => item.id === String(update.id ?? "")) : undefined;
                  const fieldLabels: Record<string,string> = { name:"Имя", role:"Роль", traits:"Черты", biography:"Биография", notes:"Заметки", appearance:"Внешность", goals:"Цели", fears:"Страхи", secrets:"Секреты", customFields:"Пользовательские поля (JSON)" };
                  return <div className="assistant-action-change assistant-batch-character" key={String(update.id ?? index)}>
                    <label className="assistant-batch-character-select"><input type="checkbox" checked={selectedBatchCharacterIds.includes(pendingAction.name === "update_characters" ? String(update.id ?? "") : String(index))} onChange={event => { const key = pendingAction.name === "update_characters" ? String(update.id ?? "") : String(index); setSelectedBatchCharacterIds(current => event.target.checked ? [...current, key] : current.filter(id => id !== key)); }}/><strong>{character?.name ?? String(update.name ?? "Новый персонаж")}</strong><small>{character?.role ?? String(update.role ?? "Новая карточка")}</small></label>
                    {Object.entries(update).filter(([key]) => key !== "id").map(([key,value]) => {
                      const oldValue = character ? (character as unknown as Record<string, unknown>)[key] : undefined;
                      const proposedValue = typeof value === "string" ? value : JSON.stringify(value, null, 2);
                      return <div className="assistant-action-change-columns" key={key}>
                        <div><span>{fieldLabels[key] ?? key} · СЕЙЧАС</span><pre>{oldValue === undefined || oldValue === null || oldValue === "" ? "—" : typeof oldValue === "string" ? oldValue : JSON.stringify(oldValue, null, 2)}</pre></div>
                        <label><span>ПРЕДЛАГАЕТ ИИ</span><textarea rows={Math.min(8,Math.max(3,proposedValue.split("\n").length))} value={proposedValue} onChange={event => setPendingAction(current => { if (!current) return current; const collectionKey = current.name === "create_characters" ? "characters" : "updates"; const items = (current.args[collectionKey] as Record<string, unknown>[]) ?? []; return { ...current, args: { ...current.args, [collectionKey]: items.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: event.target.value } : item) } }; })}/></label>
                      </div>;
                    })}
                  </div>;
                }) : Object.entries(pendingAction.args).map(([key,value]) => {
                  const actionName = pendingAction.name;
                  const target = actionName.endsWith("_character") ? data.characters.find(item => item.id === pendingAction.args.id)
                    : actionName.endsWith("_note") ? data.notes.find(item => item.id === pendingAction.args.id)
                    : actionName.endsWith("_scene") ? (data.scenes ?? []).find(item => item.id === pendingAction.args.id)
                    : actionName.endsWith("_timeline_event") ? (data.timelineEvents ?? []).find(item => item.id === pendingAction.args.id) : undefined;
                  const targetRecord = target as unknown as Record<string, unknown> | undefined;
                  const oldValue = targetRecord ? (targetRecord[key] ?? (key === "biography" ? targetRecord.notes : undefined)) : undefined;
                  const labels: Record<string,string> = { id:"ID записи", name:"Имя", title:"Название", role:"Роль", traits:"Черты", biography:"Биография", notes:"Заметки", appearance:"Внешность", goals:"Цели", fears:"Страхи", secrets:"Секреты", customFields:"Собственные поля (JSON)", text:"Текст заметки", category:"Категория", storyId:"Книга", body:"Содержимое сцены", format:"Формат", chapter:"Глава", tags:"Теги", description:"Описание", dateValue:"Дата", datePrecision:"Точность даты", endDateValue:"Конечная дата", content:"Содержание памяти", kind:"Тип записи", sourceDescription:"Источник" };
                  return <div className="assistant-action-change" key={key}>
                    <h3>{labels[key] ?? key}</h3>
                    <div className="assistant-action-change-columns">
                      <div><span>СЕЙЧАС</span><pre>{oldValue === undefined || oldValue === null || oldValue === "" ? (target ? "—" : "Новая запись") : typeof oldValue === "string" ? oldValue : JSON.stringify(oldValue, null, 2)}</pre></div>
                      <label><span>ПРЕДЛАГАЕТ ИИ</span>{(typeof value === "string" && key !== "id") || key === "customFields" || (pendingAction.name === "create_character_template" && ["fields","fieldTabs","fieldOrder","hiddenStandardFields","standardFieldLabels","fieldTabAssignments"].includes(key)) ? <textarea rows={Math.min(12,Math.max(4,(typeof value === "string" ? value : JSON.stringify(value,null,2)).split("\n").length))} value={typeof value === "string" ? value : JSON.stringify(value,null,2)} onChange={event => setPendingAction(current => current ? { ...current, args: { ...current.args, [key]: event.target.value } } : current)}/> : <pre>{typeof value === "string" ? value : JSON.stringify(value, null, 2)}</pre>}</label>
                    </div>
                  </div>;
                })}
              </div>
              <footer className="assistant-action-dialog-footer">
                {(pendingAction.name === "update_characters" || pendingAction.name === "create_characters") && <span>Выбрано: {selectedBatchCharacterIds.length} из {((pendingAction.name === "update_characters" ? pendingAction.args.updates : pendingAction.args.characters) as unknown[]).length}</span>}
                <button className="secondary-button" onClick={rejectPendingAction}>Отклонить</button>
                <button className="primary-button" onClick={applyPendingAction} disabled={(pendingAction.name === "update_characters" || pendingAction.name === "create_characters") && selectedBatchCharacterIds.length === 0}>Применить изменения</button>
              </footer>
            </section>
          </div>}
          {error && <div className="assistant-error"><AlertCircle size={16}/><span>{error}</span><button onClick={retryLastRequest} disabled={busy || !messages.some(item => item.role === "user")}>Повторить запрос</button></div>}
          <form className="assistant-composer" onSubmit={e => { e.preventDefault(); void sendMessage(); }}>
          <details className="assistant-attachment-picker">
            <summary><Paperclip size={14}/> Материалы книги</summary>
            <div className="assistant-attachment-list">{(data.assets ?? []).filter(asset => !asset.storyId || asset.storyId === activeChat?.storyId).map(asset => <label key={asset.id}><input type="checkbox" checked={attachedAssetIds.includes(asset.id)} onChange={event => setAttachedAssetIds(current => event.target.checked ? [...current,asset.id] : current.filter(id => id !== asset.id))}/><span>{asset.name}<small>{asset.textContent ? "Текстовый материал" : "Изображение"}</small></span></label>)}</div>
          </details>
            <textarea value={draft} onChange={e => setDraft(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void sendMessage(); } }} placeholder="Напиши, над чем будем работать…" rows={2} disabled={busy || !activeChat}/>
            <div className="composer-footer"><span>Enter — отправить · Shift + Enter — новая строка</span>{busy ? <button className="secondary-button" type="button" onClick={stopGeneration}><RotateCcw size={14}/> Остановить</button> : <button className="primary-button" type="submit" disabled={!draft.trim() || !activeChat}><Send size={14}/> Отправить</button>}</div>
          </form>
        </div>
      </div>
    </section>
  );
}
