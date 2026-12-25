import { useMemo, useState, type ReactNode } from "react";
import { BookOpen, Brain, ShieldCheck, Sparkles, Plus, Trash2, Archive, Merge, EyeOff, Check, X } from "lucide-react";
import type { AISettings, KnowledgeClaim, MemoryEntry, StudioData } from "./types";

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

const profiles = [
  ["proofreader", "Корректор"], ["literary-editor", "Литературный редактор"],
  ["dialogue-editor", "Редактор диалогов"], ["analyst", "Аналитик"],
  ["canon-keeper", "Хранитель канона"], ["branch-architect", "Архитектор ветвлений"],
  ["continuity-checker", "Детектор противоречий"], ["worldbuilder", "Архитектор мира"],
] as const;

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
  const [tab, setTab] = useState<"memory" | "behavior" | "knowledge" | "safety">("memory");
  const [memoryText, setMemoryText] = useState("");
  const [memoryKind, setMemoryKind] = useState<MemoryEntry["kind"]>("canonFact");
  const [memorySource, setMemorySource] = useState("");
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
  const [geminiKey, setGeminiKey] = useState(() => {
    try { return window.sessionStorage.getItem("story-studio-gemini-key") ?? ""; } catch { return ""; }
  });
  const [keySaved, setKeySaved] = useState(() => {
    try { return Boolean(window.sessionStorage.getItem("story-studio-gemini-key")); } catch { return false; }
  });

  const settings: AISettings = data.aiSettings ?? {
    mode: "coauthor", profile: "literary-editor", autoMode: true,
    confirmationLevel: "important", contextMaterialIds: [], includeChatMemory: true,
    protectSpoilers: true,
  };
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

  function updateSettings(patch: Partial<AISettings>) {
    onDataChange(prev => ({ ...prev, aiSettings: { ...settings, ...patch } }));
  }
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
        excludedFromContext: current?.excludedFromContext ?? false, confidence: current?.confidence,
        createdAt: current?.createdAt ?? now, updatedAt: now,
      };
      return { ...prev, memories: editingMemory ? (prev.memories ?? []).map(item => item.id === editingMemory ? entry : item) : [...(prev.memories ?? []), entry],
        auditLog: [...(prev.auditLog ?? []), audit(editingMemory ? "ai.memory.update" : "ai.memory.create", `Сохранена запись памяти: ${entry.content.slice(0, 90)}`, entry.id)] };
    });
    setMemoryText(""); setMemorySource(""); setEditingMemory(null);
  }
  function editMemory(entry: MemoryEntry) {
    setEditingMemory(entry.id); setMemoryText(entry.content); setMemoryKind(entry.kind); setMemorySource(entry.sourceDescription ?? "");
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
    const selected = memories.filter(item => item.status === "confirmed" && !item.excludedFromContext).slice(0, 2);
    if (selected.length < 2) { alert("Для объединения нужны хотя бы две подтверждённые записи, разрешённые для контекста."); return; }
    const [first, second] = selected;
    if (!confirm(`Объединить две записи в одну? Исходные записи будут сохранены в архиве.\n\n1. ${first.content}\n\n2. ${second.content}`)) return;
    const now = new Date().toISOString();
    onDataChange(prev => ({ ...prev, memories: [...(prev.memories ?? []).map(item => selected.some(chosen => chosen.id === item.id) ? { ...item, archivedAt: now, excludedFromContext: true } : item),
      { ...first, id: uid(), content: `${first.content}\n${second.content}`, sourceDescription: [first.sourceDescription, second.sourceDescription].filter(Boolean).join(" · "), createdAt: now, updatedAt: now }],
      auditLog: [...(prev.auditLog ?? []), audit("ai.memory.merge", "Объединены две записи памяти; оригиналы сохранены в архиве")] }));
  }
  function flagConflict() {
    const pair = memories.filter(item => item.status === "confirmed" && !item.excludedFromContext).slice(0, 2);
    if (pair.length < 2) { alert("Для фиксации противоречия нужны две подтверждённые записи."); return; }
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
      <button className={tab === "safety" ? "active" : ""} onClick={() => setTab("safety")}><ShieldCheck size={15}/> Контекст и безопасность</button>
    </div>

    {tab === "memory" && <div className="ai-workbench-grid">
      <div className="panel book-panel">
        <div className="panel-heading"><div><h3>{editingMemory ? "Редактирование памяти" : "Новая запись памяти"}</h3><p>Факты и правила подтверждаются автором. Гипотезы остаются гипотезами.</p></div></div>
        <Field label="Содержание"><textarea rows={4} value={memoryText} onChange={event => setMemoryText(event.target.value)} placeholder="Например: Александр знает о катастрофе, но скрывает источник информации…"/></Field>
        <Field label="Тип записи"><select value={memoryKind} onChange={event => setMemoryKind(event.target.value as MemoryEntry["kind"])}>{memoryKinds.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
        <Field label="Источник / основание"><input value={memorySource} onChange={event => setMemorySource(event.target.value)} placeholder="Глава, сцена, заметка или решение автора"/></Field>
        <div className="section-actions"><button className="primary-button" disabled={!memoryText.trim() || !story} onClick={saveMemory}><Check size={14}/> {editingMemory ? "Сохранить" : "Добавить в память"}</button>{editingMemory && <button className="secondary-button" onClick={() => { setEditingMemory(null); setMemoryText(""); setMemorySource(""); }}>Отмена</button>}</div>
      </div>
      <div className="panel book-panel">
        <div className="panel-heading"><div><h3>Память книги</h3><p>{memories.length} записей · подтверждённые факты и рабочие гипотезы</p></div><div className="section-actions"><button className="text-button" onClick={() => setShowArchived(value => !value)}>{showArchived ? "Активная память" : "Архив"}</button><button className="text-button" onClick={mergeMemories}><Merge size={14}/> Объединить две</button><button className="text-button" onClick={flagConflict}>Зафиксировать противоречие</button></div></div>
        {memories.length ? memories.map(entry => <article className="ai-memory-card" key={entry.id}>
          <div className="ai-memory-card-head"><span className={`memory-kind-pill ${entry.kind}`}>{memoryKinds.find(([value]) => value === entry.kind)?.[1] ?? entry.kind}</span><span className="memory-status">{entry.status === "confirmed" ? "Подтверждено" : entry.status === "proposed" ? "Ожидает решения" : entry.status === "rejected" ? "Отклонено" : "Устарело"}</span></div>
          <p>{entry.content}</p>{entry.sourceDescription && <small>Источник: {entry.sourceDescription}</small>}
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
      <div className="panel book-panel"><h3>Профиль специализации</h3><div className="ai-profile-grid">{profiles.map(([id,label]) => <button key={id} className={settings.profile === id ? "selected" : ""} onClick={() => updateSettings({ profile: id })}>{label}{settings.profile === id && <Check size={14}/>}</button>)}</div><Field label="Дополнительные инструкции профиля"><textarea rows={4} value={settings.profileInstructions ?? ""} onChange={event => updateSettings({ profileInstructions: event.target.value })} placeholder="Например: избегай канцелярита, сохраняй иронию персонажей…"/></Field></div>
    </div>}

    {tab === "knowledge" && <div className="ai-workbench-grid">
      <div className="panel book-panel"><h3>Зафиксировать знание или убеждение</h3><p className="form-hint">Отделяй объективную правду от того, что думает конкретный персонаж.</p>
        <Field label="Утверждение"><textarea rows={3} value={claimText} onChange={event => setClaimText(event.target.value)} placeholder="Например: король не является отцом наследника."/></Field>
        <Field label="Персонаж"><select value={claimSubject} onChange={event => setClaimSubject(event.target.value)}><option value="">Объективная правда / никто конкретный</option>{characters.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
        <Field label="Статус утверждения"><select value={claimType} onChange={event => setClaimType(event.target.value as KnowledgeClaim["truthStatus"])}>{claimStatuses.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
        <Field label="Откуда персонаж это знает / почему так считает"><input value={claimSource} onChange={event => setClaimSource(event.target.value)} placeholder="Источник, свидетель, обман, событие…"/></Field>\n        <Field label="Кто дезинформирует (если применимо)"><select value={claimDeceiver} onChange={event => setClaimDeceiver(event.target.value)}><option value="">Не указано</option>{characters.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>\n        <Field label="Когда персонаж узнал"><input type="text" value={claimAcquiredAt} onChange={event => setClaimAcquiredAt(event.target.value)} placeholder="Дата, событие или глава"/></Field>\n        <Field label="Дополнительные заметки"><textarea rows={2} value={claimNotes} onChange={event => setClaimNotes(event.target.value)} placeholder="Как персонаж получил сведения, что изменит его убеждения…"/></Field>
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
        <Field label="Ключ Google Gemini API"><input type="password" autoComplete="off" value={geminiKey} onChange={event => { setGeminiKey(event.target.value); setKeySaved(false); }} placeholder="Вставь ключ из Google AI Studio"/></Field>
        <div className="button-row"><button className="primary-button" onClick={() => { try { if (geminiKey.trim()) window.sessionStorage.setItem("story-studio-gemini-key", geminiKey.trim()); else window.sessionStorage.removeItem("story-studio-gemini-key"); setKeySaved(Boolean(geminiKey.trim())); } catch { setKeySaved(false); alert("Браузер не разрешил сохранить ключ в этой вкладке."); } }}>{keySaved ? "Ключ сохранён в этой вкладке" : "Сохранить ключ для этой вкладки"}</button><button className="text-button" onClick={() => { window.sessionStorage.removeItem("story-studio-gemini-key"); setGeminiKey(""); setKeySaved(false); }}>Удалить ключ</button></div>
        <p className="form-hint">Ключ хранится только в sessionStorage этой вкладки и не попадает в проект, GitHub или резервную копию. Важно: браузерный ключ всё равно доступен коду страницы; используй отдельный ключ с ограничениями и лимитами. Для максимальной защиты позже подключим серверный прокси.</p>
        <Field label="Адрес защищённого ИИ-сервера (необязательно)"><input type="url" value={settings.apiEndpoint ?? ""} onChange={event => updateSettings({ apiEndpoint: event.target.value })} placeholder="https://your-domain.example/api/chat"/></Field>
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
