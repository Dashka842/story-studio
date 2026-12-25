import { useMemo, useRef, useState } from "react";
import { Activity, AlertCircle, Clock3, Download, Play, Plus, RotateCcw, ShieldCheck, Square, Star, Upload, Users, Workflow } from "lucide-react";
import type { AIProfile, AIWorkflowDefinition, AIWorkflowRun, AIWorkflowRunStep, StudioData } from "./types";

type Props = { data: StudioData; storyId: string | null; universeId: string; onDataChange: (next: StudioData | ((prev: StudioData) => StudioData)) => void };
const WORKER = "https://story-studio-gemini.dashahromova842.workers.dev";
const agentProfiles: AIProfile[] = [
  { id: "literary-editor", name: "Литературный редактор", description: "Стиль, ритм и выразительность.", instructions: "Анализируй художественную выразительность, ритм, композицию и ясность текста.", allowedActions: [] },
  { id: "canon-keeper", name: "Хранитель канона", description: "Факты, правила и непротиворечивость.", instructions: "Проверяй каждый вывод по доступным каноническим материалам. Отделяй подтверждённое от предположений.", allowedActions: [] },
  { id: "continuity-checker", name: "Детектор противоречий", description: "Логика, хронология и причинность.", instructions: "Ищи противоречия, пропущенные причинные связи, несостыковки времени и последствий.", allowedActions: [] },
  { id: "character-psychologist", name: "Психолог персонажей", description: "Мотивация, эмоции и поведение.", instructions: "Оценивай мотивацию, психологическую достоверность, эмоциональные реакции и арки персонажей.", allowedActions: [] },
  { id: "worldbuilder", name: "Мировед", description: "Устройство мира и его правила.", instructions: "Проверяй внутреннюю логику мира, географию, культуру, магию, технологии и социальные правила.", allowedActions: [] },
  { id: "dialogue-editor", name: "Редактор диалогов", description: "Голоса персонажей и естественность речи.", instructions: "Проверяй индивидуальность голосов, подтекст, естественность и динамику диалогов.", allowedActions: [] },
  { id: "proofreader", name: "Корректор", description: "Язык, орфография и пунктуация.", instructions: "Находи языковые ошибки и не переписывай авторский стиль без необходимости.", allowedActions: [] },
  { id: "analyst", name: "Сюжетный аналитик", description: "Структура, конфликт и темп.", instructions: "Анализируй конфликт, ставки, темп, причинно-следственную структуру и сюжетные линии.", allowedActions: [] },
];
const makeId = () => "flow-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7);
const templates: AIWorkflowDefinition[] = [
  { id: "template-chapter-audit", name: "Комплексная проверка главы", description: "Последовательно проверяет драматургию, канон и язык.", createdAt: "", updatedAt: "", steps: [
    { id: "s1", title: "Драматургия и темп", profileId: "analyst", instruction: "Проведи структурный анализ выбранных сцен: конфликт, ставки, темп, цель сцены, поворот и эмоциональная динамика. Дай конкретные замечания." },
    { id: "s2", title: "Канон и непротиворечивость", profileId: "canon-keeper", instruction: "Проверь фактическую согласованность предыдущего анализа с каноном, персонажами, миром и хронологией. Не додумывай отсутствующие факты." },
    { id: "s3", title: "Язык и диалоги", profileId: "proofreader", instruction: "Проверь язык, орфографию, пунктуацию и ясность. Сохраняй индивидуальный авторский голос." },
  ] },
  { id: "template-character", name: "Аудит персонажей", description: "Психология, мотивация, голос и соответствие канону.", createdAt: "", updatedAt: "", steps: [
    { id: "s1", title: "Психологический профиль", profileId: "character-psychologist", instruction: "Оцени мотивацию, страхи, цели, внутренние противоречия и правдоподобие поведения персонажей." },
    { id: "s2", title: "Голос и диалоги", profileId: "dialogue-editor", instruction: "Проверь, различаются ли голоса персонажей и соответствуют ли реплики их характеру и знаниям." },
    { id: "s3", title: "Проверка канона", profileId: "canon-keeper", instruction: "Сверь выводы с биографиями, отношениями, секретами и установленными фактами." },
  ] },
  { id: "template-world", name: "Проверка целостности мира", description: "Ищет противоречия в правилах мира, событиях и сюжетных последствиях.", createdAt: "", updatedAt: "", steps: [
    { id: "s1", title: "Правила мира", profileId: "worldbuilder", instruction: "Проверь внутреннюю согласованность устройства мира и последствия установленных правил." },
    { id: "s2", title: "Хронология и причинность", profileId: "continuity-checker", instruction: "Найди временные несостыковки, невозможные последовательности и нарушения причинности." },
    { id: "s3", title: "Сводка рисков", profileId: "analyst", instruction: "Собери предыдущие замечания в приоритетный список проблем и предложи безопасные варианты исправления без изменения канона." },
  ] },
];

function makeContext(data: StudioData, storyId: string | null, universeId: string) {
  const story = data.stories.find(item => item.id === storyId);
  if (!story) return { selectedStory: null, activeUniverseId: universeId, stories: [], characters: [], scenes: [], notes: [], entities: [], relations: [], timelineEvents: [], memories: [], knowledgeClaims: [], protectSpoilers: true };
  const inUniverse = (item: { universeId?: string }) => !item.universeId || item.universeId === universeId;
  return {
    selectedStory: { title: story.title, genre: story.genre, description: story.description },
    activeUniverseId: universeId,
    stories: [story],
    characters: data.characters.filter(item => item.storyId === storyId && inUniverse(item)).slice(0, 80),
    scenes: (data.scenes ?? []).filter(item => item.storyId === storyId && inUniverse(item)).slice(0, 80),
    notes: data.notes.filter(item => item.storyId === storyId).slice(0, 80),
    entities: (data.entities ?? []).filter(item => item.storyId === storyId && inUniverse(item) && !item.archived).slice(0, 80),
    relations: (data.relations ?? []).filter(item => item.storyId === storyId && inUniverse(item)).slice(0, 100),
    timelineEvents: (data.timelineEvents ?? []).filter(item => item.storyId === storyId && inUniverse(item)).slice(0, 100),
    memories: (data.memories ?? []).filter(item => item.storyId === storyId && item.status === "confirmed" && !item.excludedFromContext && !item.archivedAt && item.kind !== "chatMemory").slice(0, 60),
    knowledgeClaims: (data.knowledgeClaims ?? []).filter(item => item.storyId === storyId && inUniverse(item)).map(item => ({ ...item, spoilerProtected: item.readerDisclosure === "hidden" })),
    protectSpoilers: true,
  };
}

export default function AIOrchestration({ data, storyId, universeId, onDataChange }: Props) {
  const [goal, setGoal] = useState("Проведи комплексную проверку выбранной книги. Выдели только обоснованные проблемы, укажи материалы-основания и предложи варианты исправления без самостоятельного изменения данных.");
  const [selectedTemplate, setSelectedTemplate] = useState(templates[0].id);
  const [selectedAgents, setSelectedAgents] = useState<string[]>(data.aiSettings?.preferredAgents?.length ? data.aiSettings.preferredAgents : ["analyst", "canon-keeper", "literary-editor"]);
  const [health, setHealth] = useState<{ status: "idle" | "checking" | "ok" | "error"; message: string; latency?: number }>({ status: "idle", message: "Проверка ещё не запускалась." });
  const [busy, setBusy] = useState(false);
  const [importError, setImportError] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const workflows = data.aiWorkflows ?? [];
  const runs = (data.aiWorkflowRuns ?? []).filter(run => !storyId || run.storyId === storyId).slice().reverse();
  const chosenTemplate = templates.find(item => item.id === selectedTemplate) ?? templates[0];
  const savedFavorites = data.aiSettings?.favoriteProfiles ?? [];
  const savedAgents = useMemo(() => selectedAgents.map(id => agentProfiles.find(item => item.id === id)).filter((item): item is AIProfile => Boolean(item)), [selectedAgents]);

  function updateRun(runId: string, updater: (run: AIWorkflowRun) => AIWorkflowRun) {
    onDataChange(prev => ({ ...prev, aiWorkflowRuns: (prev.aiWorkflowRuns ?? []).map(run => run.id === runId ? updater(run) : run) }));
  }
  function saveWorkflow(source: AIWorkflowDefinition) {
    const now = new Date().toISOString();
    const saved = { ...source, id: makeId(), createdAt: now, updatedAt: now, steps: source.steps.map(step => ({ ...step, id: makeId() })) };
    onDataChange(prev => ({ ...prev, aiWorkflows: [...(prev.aiWorkflows ?? []), saved], automationRules: [...(prev.automationRules ?? []), { id: makeId(), storyId: storyId ?? undefined, name: saved.name, enabled: true, trigger: { op: "literal", value: true }, triggerLabel: "Ручной запуск", workflowId: saved.id, actions: [{ type: "run_ai_workflow", targetId: saved.id, values: {} }] }] }));
    return saved;
  }
  function toggleFavorite(profileId: string) {
    const next = savedFavorites.includes(profileId) ? savedFavorites.filter(id => id !== profileId) : [...savedFavorites, profileId];
    onDataChange(prev => ({ ...prev, aiSettings: { ...(prev.aiSettings ?? { mode: "coauthor", profile: "literary-editor", autoMode: true, confirmationLevel: "important", contextMaterialIds: [], includeChatMemory: true, protectSpoilers: true }), favoriteProfiles: next } }));
  }
  function toggleAgent(profileId: string) {
    const next = selectedAgents.includes(profileId) ? selectedAgents.filter(id => id !== profileId) : [...selectedAgents, profileId];
    setSelectedAgents(next);
    onDataChange(prev => ({ ...prev, aiSettings: { ...(prev.aiSettings ?? { mode: "coauthor", profile: "literary-editor", autoMode: true, confirmationLevel: "important", contextMaterialIds: [], includeChatMemory: true, protectSpoilers: true }), preferredAgents: next } }));
  }
  async function checkHealth() {
    setHealth({ status: "checking", message: "Проверяю доступность защищённого Worker…" });
    const started = Date.now();
    try {
      const response = await fetch(WORKER + "/api/health", { method: "GET" });
      const payload = await response.json();
      if (!response.ok || !payload.ok || !payload.keyConfigured) throw new Error(payload.error || "Worker доступен, но Gemini API key не настроен.");
      setHealth({ status: "ok", message: `Worker доступен · провайдеры: ${(payload.providers ?? [payload.provider]).filter(Boolean).join(", ")} · ключи настроены`, latency: Date.now() - started });
      onDataChange(prev => ({ ...prev, auditLog: [...(prev.auditLog ?? []), { id: makeId(), storyId: storyId ?? undefined, actor: "system", action: "ai.health.check", summary: "Проверка AI Worker успешна", createdAt: new Date().toISOString() }] }));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Не удалось проверить Worker.";
      setHealth({ status: "error", message });
      onDataChange(prev => ({ ...prev, auditLog: [...(prev.auditLog ?? []), { id: makeId(), storyId: storyId ?? undefined, actor: "system", action: "ai.health.error", summary: message, createdAt: new Date().toISOString() }] }));
    }
  }
  async function runWorkflow(workflow: AIWorkflowDefinition, retryGoal = goal) {
    if (busy || !storyId) return;
    if (!retryGoal.trim()) { alert("Опиши задачу для ИИ-команды."); return; }
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    const runId = makeId();
    const context = makeContext(data, storyId, universeId);
    const initialSteps: AIWorkflowRunStep[] = workflow.steps.map(step => ({ id: step.id, title: step.title, profileId: step.profileId, status: "pending" }));
    const initialRun: AIWorkflowRun = { id: runId, workflowId: workflow.id, workflowName: workflow.name, goal: retryGoal, storyId, universeId, status: "running", steps: initialSteps, startedAt: new Date().toISOString() };
    onDataChange(prev => ({ ...prev, aiWorkflowRuns: [...(prev.aiWorkflowRuns ?? []), initialRun].slice(-40) }));
    let previousReports = "";
    try {
      for (let index = 0; index < workflow.steps.length; index++) {
        if (controller.signal.aborted) throw new DOMException("Stopped", "AbortError");
        const step = workflow.steps[index];
        const profile = agentProfiles.find(item => item.id === step.profileId) ?? agentProfiles[0];
        updateRun(runId, run => ({ ...run, steps: run.steps.map((item, i) => i === index ? { ...item, status: "running", startedAt: new Date().toISOString() } : item) }));
        const prompt = `ЗАДАЧА АВТОРА:\n${retryGoal}\n\nЭТАП: ${step.title}\nИНСТРУКЦИЯ ЭТАПА: ${step.instruction}\n\n${previousReports ? "ОТЧЁТЫ ПРЕДЫДУЩИХ СПЕЦИАЛИСТОВ (проверяй их, не принимай на веру):\n" + previousReports.slice(-18000) : "Это первый этап. Проведи независимый анализ."}\n\nФОРМАТ ОТВЕТА:\n1. Выводы с уровнем уверенности.\n2. Конкретные основания из материалов книги (названия/ID).\n3. Проблемы и их приоритет.\n4. Варианты исправления. Не изменяй материалы и не выдавай гипотезы за канон.`;
        const response = await fetch(WORKER + "/api/chat", {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
          body: JSON.stringify({ provider: data.aiSettings?.provider ?? "auto", messages: [{ role: "user", content: prompt }], studioContext: { ...context, mode: "advisor", profile: profile.id, profileInstructions: profile.instructions, allowedActions: [], generation: { temperature: 0.35, maxOutputTokens: 3072 } } }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || `Ошибка ИИ на этапе «${step.title}» (HTTP ${response.status}).`);
        if (typeof payload.reply !== "string" || !payload.reply.trim()) throw new Error(`ИИ вернул пустой ответ на этапе «${step.title}».`);
        previousReports += `\n\n## ${step.title} · ${profile.name}\n${payload.reply}`;
        updateRun(runId, run => ({ ...run, steps: run.steps.map((item, i) => i === index ? { ...item, status: "completed", output: payload.reply, finishedAt: new Date().toISOString() } : item) }));
      }
      updateRun(runId, run => ({ ...run, status: "completed", finishedAt: new Date().toISOString() }));
      onDataChange(prev => ({ ...prev, auditLog: [...(prev.auditLog ?? []), { id: makeId(), storyId, actor: "assistant", action: "ai.workflow.complete", summary: `Завершён многоэтапный сценарий «${workflow.name}»`, createdAt: new Date().toISOString() }] }));
    } catch (error) {
      const cancelled = error instanceof DOMException && error.name === "AbortError";
      const message = cancelled ? "Остановлено автором." : error instanceof Error ? error.message : "Неизвестная ошибка задачи.";
      updateRun(runId, run => ({ ...run, status: cancelled ? "cancelled" : "failed", error: message, finishedAt: new Date().toISOString(), steps: run.steps.map(step => step.status === "running" ? { ...step, status: cancelled ? "cancelled" : "failed", error: message, finishedAt: new Date().toISOString() } : step) }));
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      setBusy(false);
    }
  }
  function stopWorkflow() { abortRef.current?.abort(); }
  function exportBackup() {
    const blob = new Blob([JSON.stringify({ ...data, exportedAt: new Date().toISOString(), app: "Story Studio" }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a"); link.href = url; link.download = `story-studio-backup-${new Date().toISOString().slice(0, 10)}.json`; link.click();
    URL.revokeObjectURL(url);
  }
  async function importBackup(file?: File) {
    if (!file) return;
    setImportError("");
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || !Array.isArray(parsed.stories) || !Array.isArray(parsed.characters) || !Array.isArray(parsed.notes)) throw new Error("Файл не похож на резервную копию Story Studio.");
      if (!confirm(`Заменить текущие данные импортированной копией?\nКниг: ${parsed.stories.length}; персонажей: ${parsed.characters.length}; заметок: ${parsed.notes.length}. Перед импортом рекомендуется скачать текущую копию.`)) return;
      onDataChange({ ...parsed, schemaVersion: 5 });
    } catch (error) { setImportError(error instanceof Error ? error.message : "Не удалось прочитать файл."); }
  }
  const totalBytes = new Blob([JSON.stringify(data)]).size;
  const activeWorkflow = [...templates, ...workflows].find(item => item.id === selectedTemplate) ?? templates[0];
  const automationRules = (data.automationRules ?? []).filter(rule => rule.workflowId && (!storyId || rule.storyId === storyId));

  return <div className="ai-orchestration">
    <div className="ai-orch-intro"><div><div className="eyebrow">АВТОМАТИЗАЦИЯ И КОМАНДА ИИ</div><h3>Многоэтапные задачи</h3><p>Несколько специализированных профилей последовательно анализируют материалы. Результаты сохраняются, а исходные данные книги не меняются.</p></div><div className="ai-orch-counter"><Workflow size={18}/><b>{runs.length}</b><span>запусков</span></div></div>
    <div className="ai-orch-grid">
      <section className="panel book-panel">
        <div className="panel-heading"><div><h3>Сценарии работы</h3><p>Готовые цепочки и сохранённые авторские процессы.</p></div></div>
        <label className="field"><span>Сценарий</span><select value={selectedTemplate} onChange={event => setSelectedTemplate(event.target.value)}>{templates.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}{workflows.map(item => <option key={item.id} value={item.id}>{item.name} · мой</option>)}</select></label>
        <div className="ai-orch-description">{[...templates, ...workflows].find(item => item.id === selectedTemplate)?.description}</div>
        <div className="ai-orch-steps">{([...[...templates, ...workflows].find(item => item.id === selectedTemplate)?.steps ?? []]).map((step, index) => <div className="ai-orch-step" key={step.id}><span>{index + 1}</span><div><b>{step.title}</b><small>{agentProfiles.find(item => item.id === step.profileId)?.name ?? step.profileId}</small></div></div>)}</div>
        <label className="field"><span>Задача / фокус анализа</span><textarea rows={4} value={goal} onChange={event => setGoal(event.target.value)} placeholder="Что именно проверить или исследовать?"/></label>
        <div className="ai-orch-actions">
          <button className="primary-button" disabled={!storyId || busy} onClick={() => runWorkflow(activeWorkflow)}><Play size={14}/> Запустить цепочку</button>
          <button className="secondary-button" onClick={() => { const saved = saveWorkflow(activeWorkflow); setSelectedTemplate(saved.id); }}><Plus size={14}/> Сохранить копию</button>
          {busy && <button className="secondary-button" onClick={stopWorkflow}><Square size={13}/> Остановить</button>}
        </div>
        {!storyId && <p className="form-hint">Выбери книгу, чтобы запустить задачу.</p>}
      </section>
      <section className="panel book-panel">
        <div className="panel-heading"><div><h3>Команда ИИ</h3><p>Настрой специализации и избранные профили.</p></div><Users size={18}/></div>
        {agentProfiles.map(profile => <div className="ai-agent-row" key={profile.id}><label><input type="checkbox" checked={selectedAgents.includes(profile.id)} onChange={() => toggleAgent(profile.id)}/><span><b>{profile.name}</b><small>{profile.description}</small></span></label><button className={savedFavorites.includes(profile.id) ? "is-favorite" : ""} title="В избранное" onClick={() => toggleFavorite(profile.id)}><Star size={15} fill={savedFavorites.includes(profile.id) ? "currentColor" : "none"}/></button></div>)}
        <div className="ai-orch-summary"><b>Текущий состав · {savedAgents.length}</b><span>{savedAgents.map(item => item.name).join(" → ") || "Выбери хотя бы одного специалиста."}</span></div>
        <button className="secondary-button" disabled={!savedAgents.length} onClick={() => {
          const custom: AIWorkflowDefinition = { id: makeId(), name: "Моя команда экспертов", description: "Последовательная проверка несколькими выбранными специалистами.", createdAt: "", updatedAt: "", steps: savedAgents.map((profile, index) => ({ id: `agent-${index}`, title: profile.name, profileId: profile.id, instruction: profile.instructions })) };
          const saved = saveWorkflow(custom); setSelectedTemplate(saved.id);
        }}>Создать цепочку из команды</button>
      </section>
    </div>
    <section className="panel book-panel ai-orch-automations"><div className="panel-heading"><div><h3><Workflow size={16}/> Сохранённые автоматизации</h3><p>Повторно используемые цепочки с ручным запуском и журналом результатов.</p></div></div>{automationRules.length ? automationRules.map(rule => <div className="ai-automation-row" key={rule.id}><label><input type="checkbox" checked={rule.enabled} onChange={event => onDataChange(prev => ({ ...prev, automationRules: (prev.automationRules ?? []).map(item => item.id === rule.id ? { ...item, enabled: event.target.checked } : item) }))}/><span><b>{rule.name}</b><small>{rule.triggerLabel ?? "Ручной запуск"}</small></span></label><button className="text-button" disabled={!rule.enabled || busy} onClick={() => { const workflow = workflows.find(item => item.id === rule.workflowId); if (workflow) void runWorkflow(workflow); }}><Play size={13}/> Запустить</button></div>) : <p className="form-hint">Сохрани сценарий выше — он появится здесь как повторно используемая автоматизация.</p>}<p className="form-hint">Фоновые расписания пока не запускаются: GitHub Pages не работает в закрытой вкладке. Для этого позже подключим серверный планировщик.</p></section>
    <section className="panel book-panel ai-orch-reliability">
      <div className="panel-heading"><div><h3><ShieldCheck size={16}/> Надёжность и резервные копии</h3><p>Проверка подключения, локального объёма данных и переносимость проекта.</p></div><button className="secondary-button" onClick={checkHealth} disabled={health.status === "checking"}><Activity size={14}/> {health.status === "checking" ? "Проверяю…" : "Проверить Gemini"}</button></div>
      <div className="ai-health-line"><span className={`ai-health-dot ${health.status}`}/><span>{health.message}</span>{health.latency !== undefined && <b>{health.latency} мс</b>}</div>
      <div className="ai-orch-backup-row"><div><b>Резервная копия данных</b><small>Сейчас в браузере: {(totalBytes / 1024).toFixed(1)} КБ JSON. Храни копию отдельно от браузера.</small></div><button className="secondary-button" onClick={exportBackup}><Download size={14}/> Скачать backup</button></div>
      <label className="secondary-button import-button"><Upload size={14}/> Импортировать backup<input type="file" accept=".json,application/json" onChange={event => { void importBackup(event.target.files?.[0]); event.currentTarget.value = ""; }}/></label>
      {importError && <p className="ai-import-error"><AlertCircle size={14}/>{importError}</p>}
      <p className="form-hint">Задачи выполняются только пока приложение открыто. При закрытии вкладки незавершённый запуск отмечается как прерванный. Данные хранятся локально в этом браузере; регулярные резервные копии обязательны. Автоматический фоновый запуск по расписанию потребует серверного планировщика.</p>
    </section>
    <section className="panel book-panel">
      <div className="panel-heading"><div><h3><Clock3 size={16}/> История задач</h3><p>Каждый этап и его результат можно раскрыть.</p></div></div>
      {runs.length ? runs.slice(0, 12).map(run => <article className="ai-run-card" key={run.id}><div className="ai-run-head"><div><b>{run.workflowName}</b><small>{new Date(run.startedAt).toLocaleString("ru-RU")} · {run.status === "completed" ? "Завершено" : run.status === "running" ? "Выполняется" : run.status === "failed" ? "Ошибка" : run.status === "cancelled" ? "Остановлено" : "В очереди"}</small></div>{run.status === "failed" && <button className="text-button" onClick={() => { const workflow = [...templates, ...workflows].find(item => item.id === run.workflowId); if (workflow) void runWorkflow(workflow, run.goal ?? goal); }}><RotateCcw size={13}/> Повторить</button>}</div>{run.error && <p className="ai-run-error">{run.error}</p>}{run.steps.map((step, index) => <details className="ai-run-step" key={step.id}><summary><span>{index + 1}. {step.title}</span><small>{step.status === "completed" ? "Готово" : step.status === "running" ? "В работе" : step.status === "failed" ? "Ошибка" : step.status === "cancelled" ? "Остановлено" : "Ожидает"}</small></summary>{step.output && <pre>{step.output}</pre>}{step.error && <p className="ai-run-error">{step.error}</p>}</details>)}</article>) : <p className="form-hint">Здесь появятся результаты первых многоэтапных задач.</p>}
    </section>
  </div>;
}
