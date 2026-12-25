import { useMemo, useState, type ReactNode } from "react";
import { BookOpen, Brain, ShieldCheck, Sparkles, Plus, Trash2, Archive, Merge, EyeOff, Check, X, Search, GitBranch, Clock3, RotateCcw } from "lucide-react";
import type { AIActionProposal, AIProfile, AISettings, KnowledgeClaim, MemoryEntry, StudioData } from "./types";
import AIContextPanel from "./AIContextPanel";
import ContinuityDesk from "./ContinuityDesk";
import AIOrchestration from "./AIOrchestration";

type Props = {
  data: StudioData;
  onDataChange: (next: StudioData | ((prev: StudioData) => StudioData)) => void;
  storyId: string | null;
  onStoryChange: (id: string) => void;
  universeId: string;
};

const modes = [
  { id: "advisor", label: "Советник", detail: "Анализирует и рекомендует. Не меняет материалы." },
  { id: "coauthor", label: "Соавтор", detail: "Готовит варианты и черновики. Изменения — после подтверждения." },
  { id: "executor", label: "Исполнитель", detail: "Выполняет только разрешённые действия; критические требуют отдельного подтверждения." },
] as const;

const builtInProfiles: AIProfile[] = [{"id":"general","name":"Универсальный помощник","description":"Общая работа с книгой.","instructions":"","allowedActions":["propose_memory","create_character","create_note","create_scene","create_timeline_event"],"builtIn":true},{"id":"proofreader","name":"Корректор","description":"Орфография, пунктуация и грамматика.","instructions":"","allowedActions":[],"builtIn":true},{"id":"literary-editor","name":"Литературный редактор","description":"Стиль, выразительность и ритм прозы.","instructions":"","allowedActions":[],"builtIn":true},{"id":"dialogue-editor","name":"Редактор диалогов","description":"Естественность речи и индивидуальность голосов.","instructions":"","allowedActions":[],"builtIn":true},{"id":"scene-editor","name":"Редактор сцен","description":"Композиция, динамика и драматургия сцен.","instructions":"","allowedActions":[],"builtIn":true},{"id":"analyst","name":"Аналитик","description":"Анализ сюжета и структуры.","instructions":"","allowedActions":[],"builtIn":true},{"id":"canon-keeper","name":"Хранитель канона","description":"Проверка фактов и соответствия канону.","instructions":"","allowedActions":["propose_memory","update_character","update_scene","update_timeline_event"],"builtIn":true},{"id":"branch-architect","name":"Архитектор ветвлений","description":"Альтернативы, выборы и последствия.","instructions":"","allowedActions":["propose_memory","create_scene","update_scene","create_timeline_event","update_timeline_event"],"builtIn":true},{"id":"character-psychologist","name":"Психолог персонажей","description":"Мотивация и психологическая достоверность.","instructions":"","allowedActions":[],"builtIn":true},{"id":"worldbuilder","name":"Мировед","description":"Логика мира, культур и систем.","instructions":"","allowedActions":[],"builtIn":true},{"id":"continuity-checker","name":"Детектор противоречий","description":"Поиск несоответствий и сюжетных ошибок.","instructions":"","allowedActions":[],"builtIn":true},{"id":"coauthor","name":"Соавтор","description":"Совместная разработка идей и текста.","instructions":"","allowedActions":["propose_memory","create_character","create_note","create_scene","create_timeline_event"],"builtIn":true}];

const memoryKinds: Array<[MemoryEntry["kind"], string]> = [
  ["canonFact", "Канонический факт"], ["authorRule", "Авторское правило"],
  ["workingHypothesis", "Рабочая гипотеза"], ["chatMemory", "Память чата"],
];

const claimStatuses: Array<[KnowledgeClaim["truthStatus"], string]> = [
  ["authorTruth", "Объективная правда"], ["belief", "Убеждение"],
  ["false", "Ложное убеждение"], ["suspected", "Подозрение"], ["unknown", "Неизвестно"],
];

function uid() { return `ai-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`; }

export default function AIWorkbench({ data, onDataChange, storyId, onStoryChange, universeId }: Props) {
  const [tab, setTab] = useState<"memory" | "behavior" | "knowledge" | "safety" | "context" | "continuity" | "actions" | "orchestration">("memory");
  const [memoryText, setMemoryText] = useState("");
  const [memoryKind, setMemoryKind] = useState<MemoryEntry["kind"]>("canonFact");
  const [memorySource, setMemorySource] = useState("");
  const [memoryChatId, setMemoryChatId] = useState("");
  const [memoryConfidence, setMemoryConfidence] = useState("0.8");
  const [editingMemory, setEditingMemory] = useState<string | null>(null);
  const [claimText, setClaimText] = useState("");
  const [claimSubject, setClaimSubject] = useState("");
  const [claimType, setClaimType] = useState<KnowledgeClaim["truthStatus"]>("authorTruth");
  const [claimSource, setClaimSource] = useState("");
  const [claimDisclosure, setClaimDisclosure] = useState<NonNullable<KnowledgeClaim["readerDisclosure"]>>("hidden");
  const [claimDeceiver, setClaimDeceiver] = useState("");
  const [claimAcquiredAt, setClaimAcquiredAt] = useState("");
  const [claimDisclosureAt, setClaimDisclosureAt] = useState("");
  const [claimNotes, setClaimNotes] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [profileDraft, setProfileDraft] = useState<AIProfile | null>(null);
  const baseSettings: AISettings = data.aiSettings ?? { mode: "coauthor", profile: "literary-editor", autoMode: true, confirmationLevel: "important", contextMaterialIds: [], includeChatMemory: true, protectSpoilers: true };
  const settings: AISettings = { ...baseSettings, ...(storyId ? baseSettings.storyOverrides?.[storyId] : {}) };
  const allProfiles = [...builtInProfiles, ...(baseSettings.customProfiles ?? [])];
  const story = data.stories.find(item => item.id === storyId);
  const memories = (data.memories ?? []).filter(item =>
    (item.storyId === storyId || (!storyId && !item.storyId)) &&
    (showArchived ? Boolean(item.archivedAt) : !item.archivedAt)
  ).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const claims = (data.knowledgeClaims ?? []).filter(item => item.storyId === storyId);
  const characters = data.characters.filter(item => item.storyId === storyId && (!item.universeId || item.universeId === universeId));
  const materialOptions = useMemo(() => [
    ...characters.map(item => ({ id: item.id, label: `Персонаж: ${item.name}` })),
    ...(data.scenes ?? []).filter(item => item.storyId === storyId && (!item.universeId || item.universeId === universeId)).map(item => ({ id: item.id, label: `Сцена: ${item.title}` })),
    data.notes.filter(item => item.storyId === storyId).map(item => ({ id: item.id, label: `Заметка: ${item.title}` })),
    (data.entities ?? []).filter(item => item.storyId === storyId && (!item.universeId || item.universeId === universeId)).map(item => ({ id: item.id, label: `Энциклопедия: ${item.title}` })),
  ].flat(), [data.characters, data.scenes, data.notes, data.entities, storyId, universeId]);

  function undoAIAction(action: AIActionProposal) {
    if (action.status !== "approved" || !action.targetCollection) return;
    if (!confirm("Отменить это действие ИИ?")) return;
    const currentRecords = (((data as unknown as Record<string, unknown>)[action.targetCollection] ?? []) as Array<Record<string, unknown>>);
    if (action.createdRecordId && !currentRecords.some(record => record.id === action.createdRecordId)) { alert("Нельзя отменить: созданная запись уже отсутствует."); return; }
    if (action.targetId && action.afterSnapshot) { const current = currentRecords.find(record => record.id === action.targetId); if (!current || !Object.keys(action.afterSnapshot).every(key => JSON.stringify(current[key]) === JSON.stringify(action.afterSnapshot?.[key]))) { alert("Запись изменилась после действия ИИ. Автоматическая отмена остановлена, чтобы не затереть новые правки."); return; } }
    onDataChange(prev => {
      const collection = action.targetCollection as "characters" | "notes" | "memories" | "scenes" | "timelineEvents";
      const records = (((prev as unknown as Record<string, unknown>)[collection] ?? []) as Array<Record<string, unknown>>);
      let updated = records;
      if (action.createdRecordId) updated = records.filter(record => record.id !== action.createdRecordId);
      else if (action.targetId && action.beforeSnapshot) {
        const current = records.find(record => record.id === action.targetId);
        if (!current) return prev;
        if (action.afterSnapshot && !Object.keys(action.afterSnapshot).every(key => JSON.stringify(current[key]) === JSON.stringify(action.afterSnapshot?.[key]))) return prev;
        updated = records.map(record => record.id === action.targetId ? action.beforeSnapshot! : record);
      } else return prev;
      const mutable = { ...prev } as unknown as Record<string, unknown>;
      mutable[collection] = updated;
      mutable.aiActionHistory = (prev.aiActionHistory ?? []).map(item => item.id === action.id ? { ...item, status: "undone", reviewedAt: new Date().toISOString() } : item);
      mutable.auditLog = [...(prev.auditLog ?? []), { id: "audit-" + Date.now(), storyId: action.storyId, actor: "author", action: "ai.action.undo", targetType: collection, targetId: action.targetId ?? action.createdRecordId, summary: "Автор отменил действие ИИ: " + action.summary, createdAt: new Date().toISOString() }];
      return mutable as unknown as StudioData;
    });
  }

  function updateSettings(patch: Partial<AISettings>) {
    onDataChange(prev => { const current = prev.aiSettings ?? baseSettings; if (!storyId) return { ...prev, aiSettings: { ...current, ...patch } }; const overrides = current.storyOverrides ?? {}; return { ...prev, aiSettings: { ...current, storyOverrides: { ...overrides, [storyId]: { ...(overrides[storyId] ?? {}), ...patch } } } }; });
  }
  function saveProfile() { if (!profileDraft?.name.trim()) return; onDataChange(prev => { const current = prev.aiSettings ?? baseSettings; const profiles = current.customProfiles ?? []; const next = profiles.some(item => item.id === profileDraft.id) ? profiles.map(item => item.id === profileDraft.id ? profileDraft : item) : [...profiles, profileDraft]; return { ...prev, aiSettings: { ...current, customProfiles: next } }; }); setProfileDraft(null); }
  function deleteProfile(profile: AIProfile) { if (profile.builtIn || !confirm(`Удалить профиль «${profile.name}»?`)) return; onDataChange(prev => { const current = prev.aiSettings ?? baseSettings; return { ...prev, aiSettings: { ...current, customProfiles: (current.customProfiles ?? []).filter(item => item.id !== profile.id), profile: current.profile === profile.id ? "general" : current.profile } }; }); }
  function audit(action: string, summary: string, targetId?: string) {
    return { id: uid(), storyId: storyId ?? undefined, actor: "author" as const, action, targetType: "ai", targetId, summary, createdAt: new Date().toISOString() };
  }
  function saveMemory() {
    if (!memoryText.trim()) return;
    const now = new Date().toISOString();
    onDataChange(prev => {
      const current = (prev.memories ?? []).find(item => item.id === editingMemory);
      const entry: MemoryEntry = {
        id: editingMemory ?? uid(), storyId: storyId ?? undefined, content: memoryText.trim(),
        kind: memoryKind, status: current?.status ?? "confirmed", sourceDescription: memorySource.trim() || undefined,
        entityIds: current?.entityIds ?? [], universeId: universeId || undefined,
        sourceMaterialId: current?.sourceMaterialId, sourceMaterialType: current?.sourceMaterialType,
        chatId: memoryKind === "chatMemory" ? (memoryChatId || undefined) : undefined,
        excludedFromContext: current?.excludedFromContext ?? false, confidence: Math.max(0, Math.min(1, Number(memoryConfidence) || 0)),
        createdAt: current?.createdAt ?? now, updatedAt: now,
      };
      return { ...prev, memories: editingMemory ? (prev.memories ?? []).map(item => item.id === editingMemory ? entry : item) : [...(prev.memories ?? []), entry],
        auditLog: [...(prev.auditLog ?? []), audit(editingMemory ? "ai.memory.update" : "ai.memory.create", `Сохранена запись памяти: ${entry.content.slice(0, 90)}`, entry.id)] };
    });
    setMemoryText(""); setMemorySource(""); setMemoryChatId(""); setMemoryConfidence("0.8"); setEditingMemory(null);
  }
  function editMemory(entry: MemoryEntry) {
    setEditingMemory(entry.id); setMemoryText(entry.content); setMemoryKind(entry.kind); setMemorySource(entry.sourceDescription ?? ""); setMemoryChatId(entry.chatId ?? ""); setMemoryConfidence(String(entry.confidence ?? 0.8));
  }
  function setMemoryStatus(entry: MemoryEntry, status: MemoryEntry["status"]) {
    onDataChange(prev => ({ ...prev, memories: (prev.memories ?? []).map(item => item.id === entry.id ? { ...item, status, updatedAt: new Date().toISOString() } : item),
      auditLog: [...(prev.auditLog ?? []), audit("ai.memory.status", `Статус памяти изменён: ${status}`, entry.id)] }));
  }
  function toggleExcluded(entry: MemoryEntry) {
    onDataChange(prev => ({ ...prev, memories: (prev.memories ?? []).map(item => item.id === entry.id ? { ...item, excludedFromContext: !item.excludedFromContext, updatedAt: new Date().toISOString() } : item),
      auditLog: [...(prev.auditLog ?? []), audit("ai.memory.context", entry.excludedFromContext ? "Разрешено использование записи памяти" : "Запрещено использование записи памяти", entry.id)] }));
  }
  function archiveMemory(entry: MemoryEntry) {
    if (!confirm("Архивировать эту запись памяти? Она сохранится, но больше не будет попадать в контекст.")) return;
    onDataChange(prev => ({ ...prev, memories: (prev.memories ?? []).map(item => item.id === entry.id ? { ...item, archivedAt: new Date().toISOString(), excludedFromContext: true } : item),
      auditLog: [...(prev.auditLog ?? []), audit("ai.memory.archive", "Запись памяти архивирована", entry.id)] }));
  }
  function deleteMemory(entry: MemoryEntry) {
    if (!confirm("Удалить запись памяти без возможности восстановления?")) return;
    onDataChange(prev => ({ ...prev, memories: (prev.memories ?? []).filter(item => item.id !== entry.id),
      auditLog: [...(prev.auditLog ?? []), audit("ai.memory.delete", "Запись памяти удалена", entry.id)] }));
  }
  function mergeMemories() {
    const eligible = memories.filter(item => item.status === "confirmed" && !item.excludedFromContext);
    const first = eligible[0];
    const second = first && eligible.find(item => item.id !== first.id && item.kind === first.kind && item.chatId === first.chatId && item.universeId === first.universeId);
    if (!first || !second) { alert("Для объединения нужны две подтверждённые записи одного уровня памяти, чата и вселенной."); return; }
    const selected = [first, second];
    if (!confirm(`Объединить две записи в одну? Исходные записи будут сохранены в архиве.\n\n1. ${first.content}\n\n2. ${second.content}`)) return;
    const now = new Date().toISOString();
    onDataChange(prev => ({ ...prev, memories: [...(prev.memories ?? []).map(item => selected.some(chosen => chosen.id === item.id) ? { ...item, archivedAt: now, excludedFromContext: true } : item),
      { ...first, id: uid(), content: `${first.content}\n${second.content}`, sourceDescription: [first.sourceDescription, second.sourceDescription].filter(Boolean).join(" · "), createdAt: now, updatedAt: now }],
      auditLog: [...(prev.auditLog ?? []), audit("ai.memory.merge", "Объединены две записи памяти; оригиналы сохранены в архиве")] }));
  }
  function flagConflict() {
    const eligible = memories.filter(item => item.status === "confirmed" && !item.excludedFromContext);
    const first = eligible[0];
    const second = first && eligible.find(item => item.id !== first.id && item.kind === first.kind && item.chatId === first.chatId && item.universeId === first.universeId);
    const pair = first && second ? [first, second] : [];
    if (pair.length < 2) { alert("Для фиксации противоречия нужны две подтверждённые записи одного уровня памяти, чата и вселенной."); return; }
    const group = uid();
    onDataChange(prev => ({ ...prev, memories: (prev.memories ?? []).map(item => pair.some(entry => entry.id === item.id) ? { ...item, conflictGroupId: group, updatedAt: new Date().toISOString() } : item),
      auditLog: [...(prev.auditLog ?? []), audit("ai.memory.conflict", "Зафиксировано противоречие между двумя записями памяти")] }));
  }
  function resolveConflict(entry: MemoryEntry) {
    if (!entry.conflictGroupId || !confirm("Оставить эту запись актуальной, а остальные записи конфликта отметить устаревшими?")) return;
    onDataChange(prev => ({ ...prev, memories: (prev.memories ?? []).map(item => item.conflictGroupId === entry.conflictGroupId ? { ...item, status: item.id === entry.id ? "confirmed" : "superseded", conflictGroupId: undefined, updatedAt: new Date().toISOString() } : item),
      auditLog: [...(prev.auditLog ?? []), audit("ai.memory.resolve-conflict", "Разрешено противоречие в памяти; выбран актуальный факт", entry.id)] }));
  }
  function saveClaim() {
    if (!claimText.trim() || !storyId) return;
    const now = new Date().toISOString();
    const claim: KnowledgeClaim = { id: uid(), storyId, subjectEntityId: claimSubject || undefined, claim: claimText.trim(), truthStatus: claimType,
      sourceDescription: claimSource.trim() || undefined, readerDisclosure: claimDisclosure, updatedAt: now,
      universeId: universeId || undefined, deceptionByEntityId: claimDeceiver || undefined, acquiredAt: claimAcquiredAt || undefined, readerDisclosureAt: claimDisclosureAt || undefined, notes: claimNotes.trim() || undefined };
    onDataChange(prev => ({ ...prev, knowledgeClaims: [...(prev.knowledgeClaims ?? []), claim],
      auditLog: [...(prev.auditLog ?? []), audit("ai.knowledge.create", "Добавлено утверждение о знании персонажа", claim.id)] }));
    setClaimText(""); setClaimSource(""); setClaimSubject(""); setClaimDeceiver(""); setClaimAcquiredAt(""); setClaimDisclosureAt(""); setClaimNotes("");
  }
  function deleteClaim(claim: KnowledgeClaim) {
    if (!confirm("Удалить это утверждение?")) return;
    onDataChange(prev => ({ ...prev, knowledgeClaims: (prev.knowledgeClaims ?? []).filter(item => item.id !== claim.id),
      auditLog: [...(prev.auditLog ?? []), audit("ai.knowledge.delete", "Удалено утверждение о знании", claim.id)] }));
  }

  return <section className="ai-workbench">
    <div className="section-title-row"><div><div className="eyebrow">ИНТЕЛЛЕКТУАЛЬНОЕ ЯДРО СТУДИИ</div><h2>Память и поведение ИИ</h2><p>Настрой, что помощник знает о книге, как рассуждает и какие действия ему разрешены.</p></div><div className="ai-book-picker"><label>Книга<select value={storyId ?? ""} onChange={event => onStoryChange(event.target.value)}><option value="">Не выбрана</option>{data.stories.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label></div></div>
    {!story && <div className="panel book-panel"><b>Выбери книгу в верхней части раздела, чтобы настроить её память и знания персонажей.</b></div>}
    <div className="ai-workbench-tabs">
      <button className={tab === "memory" ? "active" : ""} onClick={() => setTab("memory")}><Brain size={15}/> Память</button>
      <button className={tab === "behavior" ? "active" : ""} onClick={() => setTab("behavior")}><Sparkles size={15}/> Режимы и профили</button>
      <button className={tab === "knowledge" ? "active" : ""} onClick={() => setTab("knowledge")}><BookOpen size={15}/> Знания и секреты</button>
      <button className={tab === "safety" ? "active" : ""} onClick={() => setTab("safety")}><ShieldCheck size={15}/> Безопасность</button>
      <button className={tab === "context" ? "active" : ""} onClick={() => setTab("context")}><Search size={15}/> Контекст и поиск</button>
      <button className={tab === "continuity" ? "active" : ""} onClick={() => setTab("continuity")}><GitBranch size={15}/> Канон и хронология</button>
      <button className={tab === "actions" ? "active" : ""} onClick={() => setTab("actions")}><Clock3 size={15}/> Действия ИИ</button>
      <button className={tab === "orchestration" ? "active" : ""} onClick={() => setTab("orchestration")}><Sparkles size={15}/> Автоматизации и команда</button>
    </div>

    {tab === "actions" && <div className="panel book-panel ai-action-history"><div className="panel-heading"><div><h3>Журнал предложений ИИ</h3><p>Предложения сохраняются отдельно от фактических изменений книги.</p></div></div>{(data.aiActionHistory ?? []).filter(item => !storyId || item.storyId === storyId).slice().reverse().map(item => <article key={item.id} className="ai-action-history-item"><div><b>{item.summary}</b><small>{new Date(item.createdAt).toLocaleString("ru-RU")} · {item.status === "proposed" ? "Ожидает решения" : item.status === "approved" ? "Подтверждено" : item.status === "undone" ? "Отменено" : "Отклонено"}</small><pre>{JSON.stringify(item.args,null,2)}</pre>{item.status === "approved" && item.targetCollection && <button className="text-button" onClick={() => undoAIAction(item)}><RotateCcw size={13}/> Отменить действие</button>}</div></article>)}{!(data.aiActionHistory ?? []).some(item => !storyId || item.storyId === storyId) && <p className="form-hint">Пока ИИ не предлагал изменений.</p>}</div>}
    {tab === "continuity" && <ContinuityDesk data={data} storyId={storyId} universeId={universeId} onDataChange={onDataChange}/>}
    {tab === "orchestration" && <AIOrchestration data={data} storyId={storyId} universeId={universeId} onDataChange={onDataChange}/>}

    {tab === "context" && <AIContextPanel data={data} storyId={storyId} universeId={universeId} selectedIds={settings.contextMaterialIds ?? []} onChange={ids => updateSettings({ contextMaterialIds: ids })}/>}

    {tab === "memory" && <div className="ai-workbench-grid">
      <div className="panel book-panel">
        <div className="panel-heading"><div><h3>{editingMemory ? "Редактирование памяти" : "Новая запись памяти"}</h3><p>Факты и правила подтверждаются автором. Гипотезы остаются гипотезами.</p></div></div>
        <Field label="Содержание"><textarea rows={4} value={memoryText} onChange={event => setMemoryText(event.target.value)} placeholder="Например: Александр знает о катастрофе, но скрывает источник информации…"/></Field>
        <Field label="Тип записи"><select value={memoryKind} onChange={event => setMemoryKind(event.target.value as MemoryEntry["kind"])}>{memoryKinds.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
        <Field label="Источник / основание"><input value={memorySource} onChange={event => setMemorySource(event.target.value)} placeholder="Глава, сцена, заметка или решение автора"/></Field>
        <Field label="Уверенность (0–1)"><input type="number" min="0" max="1" step="0.05" value={memoryConfidence} onChange={event => setMemoryConfidence(event.target.value)}/></Field>
        {memoryKind === "chatMemory" && <Field label="Отдельный чат"><select value={memoryChatId} onChange={event => setMemoryChatId(event.target.value)}><option value="">Память всех чатов книги</option>{data.chats.filter(chat => chat.storyId === storyId).map(chat => <option key={chat.id} value={chat.id}>{chat.title}</option>)}</select></Field>}
        <div className="section-actions"><button className="primary-button" disabled={!memoryText.trim() || !story} onClick={saveMemory}><Check size={14}/> {editingMemory ? "Сохранить" : "Добавить в память"}</button>{editingMemory && <button className="secondary-button" onClick={() => { setEditingMemory(null); setMemoryText(""); setMemorySource(""); setMemoryChatId(""); setMemoryConfidence("0.8"); setEditingMemory(null); }}>Отмена</button>}</div>
      </div>
      <div className="panel book-panel">
        <div className="panel-heading"><div><h3>Память книги</h3><p>{memories.length} записей · подтверждённые факты и рабочие гипотезы</p></div><div className="section-actions"><button className="text-button" onClick={() => setShowArchived(value => !value)}>{showArchived ? "Активная память" : "Архив"}</button><button className="text-button" onClick={mergeMemories}><Merge size={14}/> Объединить две</button><button className="text-button" onClick={flagConflict}>Зафиксировать противоречие</button></div></div>
        {memories.length ? memories.map(entry => <article className="ai-memory-card" key={entry.id}>
          <div className="ai-memory-card-head"><span className={`memory-kind-pill ${entry.kind}`}>{memoryKinds.find(([value]) => value === entry.kind)?.[1] ?? entry.kind}</span><span className="memory-status">{entry.status === "confirmed" ? "Подтверждено" : entry.status === "proposed" ? "Ожидает решения" : entry.status === "rejected" ? "Отклонено" : "Устарело"}</span></div>
          <p>{entry.content}</p>{entry.sourceDescription && <small>Источник: {entry.sourceDescription}</small>}<small>Уверенность: {Math.round((entry.confidence ?? 0.8) * 100)}% · {entry.chatId ? "Привязана к отдельному чату" : entry.kind === "chatMemory" ? "Общая память чатов книги" : "Память книги"}</small>
          {entry.excludedFromContext && <small className="ai-excluded-note">Исключено из контекста ИИ</small>}{entry.conflictGroupId && <small className="ai-excluded-note">Есть противоречие с другой записью памяти</small>}
          <div className="section-actions">
            {entry.status === "proposed" && <><button className="text-button" onClick={() => setMemoryStatus(entry, "confirmed")}>Подтвердить</button><button className="text-button" onClick={() => setMemoryStatus(entry, "rejected")}>Отклонить</button></>}
            <button className="text-button" onClick={() => toggleExcluded(entry)}><EyeOff size={13}/> {entry.excludedFromContext ? "Разрешить ИИ" : "Запретить ИИ"}</button>
            <button className="text-button" onClick={() => editMemory(entry)}>Изменить</button>{entry.conflictGroupId && <button className="text-button" onClick={() => resolveConflict(entry)}>Оставить актуальной</button>}{entry.status === "confirmed" && <button className="text-button" onClick={() => setMemoryStatus(entry, "superseded")}>Отметить устаревшей</button>}
            {!showArchived && <button className="text-button" onClick={() => archiveMemory(entry)}><Archive size={13}/> Архив</button>}
            <button className="text-button danger-text" onClick={() => deleteMemory(entry)}><Trash2 size={13}/></button>
          </div>
        </article>) : <p className="form-hint">Память пока пуста. Добавь факт или авторское правило, которое ИИ должен учитывать.</p>}
      </div>
    </div>}

    {tab === "behavior" && <div className="ai-workbench-grid">
      <div className="panel book-panel"><h3>Режим работы</h3><p className="form-hint">Режим определяет полномочия помощника, профиль — его специализацию.</p>
        <div className="ai-mode-list">{modes.map(mode => <button key={mode.id} className={settings.mode === mode.id ? "selected" : ""} onClick={() => updateSettings({ mode: mode.id })}><span><b>{mode.label}</b><small>{mode.detail}</small></span>{settings.mode === mode.id && <Check size={17}/>}</button>)}</div>
        <label className="ai-toggle"><input type="checkbox" checked={settings.autoMode} onChange={event => updateSettings({ autoMode: event.target.checked })}/> Предлагать режим автоматически по типу задачи</label>
      </div>
      <div className="panel book-panel"><div className="panel-heading"><div><h3>Профили специализации</h3><p>Встроенные роли и собственные профили.</p></div><button className="secondary-button" onClick={() => setProfileDraft({ id: uid(), name: "", description: "", instructions: "", allowedActions: [] })}><Plus size={14}/> Создать</button></div><div className="ai-profile-grid">{allProfiles.map(profile => <div className="ai-profile-card" key={profile.id}><button className={settings.profile === profile.id ? "selected" : ""} onClick={() => updateSettings({ profile: profile.id })}><b>{profile.name}</b><small>{profile.description}</small>{settings.profile === profile.id && <Check size={14}/>}</button><div className="ai-profile-actions"><button className="text-button" onClick={() => setProfileDraft({ ...profile })}>Настроить</button>{!profile.builtIn && <button className="text-button danger-text" onClick={() => deleteProfile(profile)}>Удалить</button>}</div></div>)}</div><Field label="Дополнительные инструкции для книги"><textarea rows={3} value={settings.profileInstructions ?? ""} onChange={event => updateSettings({ profileInstructions: event.target.value })} placeholder="Дополнительные правила для выбранной книги…"/></Field>{profileDraft && <div className="ai-profile-editor"><h4>Настройка профиля</h4><Field label="Название"><input value={profileDraft.name} onChange={e => setProfileDraft(p => p ? { ...p, name: e.target.value } : p)}/></Field><Field label="Описание"><input value={profileDraft.description} onChange={e => setProfileDraft(p => p ? { ...p, description: e.target.value } : p)}/></Field><Field label="Инструкции"><textarea rows={4} value={profileDraft.instructions} onChange={e => setProfileDraft(p => p ? { ...p, instructions: e.target.value } : p)}/></Field><Field label="Разрешённые действия"><div className="ai-profile-permissions">{[["propose_memory","Предлагать память"],["create_character","Создавать персонажей"],["update_character","Изменять персонажей"],["create_note","Создавать заметки"],["update_note","Изменять заметки"],["create_scene","Создавать сцены"],["update_scene","Изменять сцены"],["create_timeline_event","Создавать события хронологии"],["update_timeline_event","Изменять события хронологии"]].map(([id,label]) => <label key={id}><input type="checkbox" checked={profileDraft.allowedActions.includes(id)} onChange={e => setProfileDraft(p => p ? { ...p, allowedActions: e.target.checked ? [...p.allowedActions,id] : p.allowedActions.filter(x => x !== id) } : p)}/>{label}</label>)}</div></Field><div className="section-actions"><button className="primary-button" onClick={saveProfile}>Сохранить</button><button className="secondary-button" onClick={() => setProfileDraft(null)}>Отмена</button></div></div>}</div>
      <div className="panel book-panel"><h3>Параметры генерации</h3><p className="form-hint">Параметры применяются к запросам Gemini.</p><Field label="Творческая свобода"><input type="range" min="0" max="1.5" step="0.05" value={settings.temperature ?? 0.75} onChange={e => updateSettings({ temperature: Number(e.target.value) })}/><small>{(settings.temperature ?? 0.75).toFixed(2)}</small></Field><Field label="Длина ответа"><select value={settings.maxOutputTokens ?? 4096} onChange={e => updateSettings({ maxOutputTokens: Number(e.target.value) })}><option value={1024}>Короткий · 1 024</option><option value={2048}>Средний · 2 048</option><option value={4096}>Длинный · 4 096</option><option value={8192}>Очень длинный · 8 192</option></select></Field><Field label="Таймаут"><select value={settings.requestTimeoutMs ?? 90000} onChange={e => updateSettings({ requestTimeoutMs: Number(e.target.value) })}><option value={30000}>30 секунд</option><option value={60000}>60 секунд</option><option value={90000}>90 секунд</option><option value={120000}>120 секунд</option></select></Field><div className="ai-context-summary"><b>Gemini · gemini-3.8-flash</b><span>Подключение через Cloudflare Worker; ключ недоступен браузеру. Смена модели появится после проверки совместимости.</span></div></div>
    </div>}

    {tab === "knowledge" && <div className="ai-workbench-grid">
      <div className="panel book-panel"><h3>Зафиксировать знание или убеждение</h3><p className="form-hint">Отделяй объективную правду от того, что думает конкретный персонаж.</p>
        <Field label="Утверждение"><textarea rows={3} value={claimText} onChange={event => setClaimText(event.target.value)} placeholder="Например: король не является отцом наследника."/></Field>
        <Field label="Персонаж"><select value={claimSubject} onChange={event => setClaimSubject(event.target.value)}><option value="">Объективная правда / никто конкретный</option>{characters.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
        <Field label="Статус утверждения"><select value={claimType} onChange={event => setClaimType(event.target.value as KnowledgeClaim["truthStatus"])}>{claimStatuses.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
        <Field label="Откуда персонаж это знает / почему так считает"><input value={claimSource} onChange={event => setClaimSource(event.target.value)} placeholder="Источник, свидетель, обман, событие…"/></Field>
        <Field label="Кто дезинформирует (если применимо)"><select value={claimDeceiver} onChange={event => setClaimDeceiver(event.target.value)}><option value="">Не указано</option>{characters.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
        <Field label="Когда персонаж узнал"><input type="text" value={claimAcquiredAt} onChange={event => setClaimAcquiredAt(event.target.value)} placeholder="Дата, событие или глава"/></Field>
        <Field label="Дополнительные заметки"><textarea rows={2} value={claimNotes} onChange={event => setClaimNotes(event.target.value)} placeholder="Как персонаж получил сведения, что изменит его убеждения…"/></Field>
        <Field label="Когда читатель узнаёт"><input type="text" value={claimDisclosureAt} onChange={event => setClaimDisclosureAt(event.target.value)} placeholder="Глава, сцена или событие"/></Field>
        <Field label="Что знает читатель"><select value={claimDisclosure} onChange={event => setClaimDisclosure(event.target.value as typeof claimDisclosure)}><option value="hidden">Скрыто</option><option value="hinted">Есть намёки</option><option value="revealed">Раскрыто</option></select></Field>
        <button className="primary-button" disabled={!claimText.trim() || !story} onClick={saveClaim}><Plus size={14}/> Сохранить утверждение</button>
      </div>
      <div className="panel book-panel"><h3>Карта правды и убеждений</h3>{claims.length ? claims.map(claim => <article className="ai-memory-card" key={claim.id}><div className="ai-memory-card-head"><span className="memory-kind-pill">{claimStatuses.find(([value]) => value === claim.truthStatus)?.[1]}</span><span className="memory-status">{claim.readerDisclosure === "revealed" ? "Читателю раскрыто" : claim.readerDisclosure === "hinted" ? "Есть намёки" : "Спойлер скрыт"}</span></div><p>{claim.claim}</p><small>{characters.find(item => item.id === claim.subjectEntityId)?.name ?? "Объективный факт"}{claim.sourceDescription ? ` · ${claim.sourceDescription}` : ""}{claim.acquiredAt ? ` · узнал: ${claim.acquiredAt}` : ""}{claim.readerDisclosureAt ? ` · раскрытие: ${claim.readerDisclosureAt}` : ""}{claim.deceptionByEntityId ? ` · дезинформирует: ${characters.find(item => item.id === claim.deceptionByEntityId)?.name ?? "персонаж"}` : ""}</small>{claim.notes && <small>{claim.notes}</small>}<div className="section-actions"><button className="text-button" onClick={() => onDataChange(prev => ({ ...prev, knowledgeClaims: (prev.knowledgeClaims ?? []).map(item => item.id === claim.id ? { ...item, readerDisclosure: item.readerDisclosure === "hidden" ? "hinted" : item.readerDisclosure === "hinted" ? "revealed" : "hidden", updatedAt: new Date().toISOString() } : item) }))}>Изменить раскрытие</button><button className="text-button danger-text" onClick={() => deleteClaim(claim)}><Trash2 size={13}/> Удалить</button></div></article>) : <p className="form-hint">Пока нет зафиксированных знаний. Добавь правду, ложное убеждение или подозрение.</p>}</div>
    </div>}

    {tab === "safety" && <div className="ai-workbench-grid">
      <div className="panel book-panel"><h3>Контекст текущей книги</h3><p className="form-hint">Выбери материалы, которые следует учитывать при подготовке запросов к ИИ. Секреты и исключённая память не должны попадать в контекст читательских материалов.</p>
        <div className="ai-context-summary"><b>{story?.title ?? "Книга не выбрана"}</b><span>Активная вселенная: {data.universes?.find(item => item.id === universeId)?.name ?? "Канон"}</span></div>
        <label className="ai-toggle"><input type="checkbox" checked={settings.includeChatMemory} onChange={event => updateSettings({ includeChatMemory: event.target.checked })}/> Учитывать память текущего чата</label>
        <label className="ai-toggle"><input type="checkbox" checked={settings.protectSpoilers} onChange={event => updateSettings({ protectSpoilers: event.target.checked })}/> Защищать секреты и спойлеры</label>
        <div className="ai-context-summary"><b>Gemini подключён через защищённый сервер</b><span>Ключ хранится в Cloudflare Worker и не передаётся браузеру.</span></div>
        <Field label="Уровень подтверждения действий"><select value={settings.confirmationLevel} onChange={event => updateSettings({ confirmationLevel: event.target.value as AISettings["confirmationLevel"] })}><option value="all">Подтверждать каждое изменение</option><option value="important">Подтверждать важные изменения</option><option value="critical">Подтверждать только критические действия</option></select></Field>
        <div className="ai-material-checklist">{materialOptions.map(item => <label key={item.id}><input type="checkbox" checked={settings.contextMaterialIds.includes(item.id)} onChange={event => updateSettings({ contextMaterialIds: event.target.checked ? [...settings.contextMaterialIds, item.id] : settings.contextMaterialIds.filter(id => id !== item.id) })}/>{item.label}</label>)}</div>
        <small>Пустой список материалов означает общий контекст книги. Выбор материалов здесь сохраняется в настройках ИИ.</small>
      </div>
      <div className="panel book-panel"><h3>Границы безопасной работы</h3><ul className="ai-safety-list"><li>Советник не изменяет данные.</li><li>Соавтор готовит черновики, но не публикует их автоматически.</li><li>Исполнитель ограничен выбранными разрешениями.</li><li>Удаление, массовые операции и перенос в канон требуют отдельного подтверждения.</li><li>Сведения с запретом использования исключаются из будущего контекста.</li><li>Секреты с отметкой «Скрыто» не должны раскрываться в читательском тексте.</li></ul><p className="form-hint">Журнал действий автора и помощника доступен в разделе «История изменений» книги.</p></div>
    </div>}
  </section>;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}
