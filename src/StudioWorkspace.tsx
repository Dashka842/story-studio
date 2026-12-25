import { useMemo, useState } from "react";
import { CalendarDays, Check, Circle, Clock3, GitBranch, Image as ImageIcon, Lightbulb, Map as MapIcon, Network, PanelsTopLeft, Plus, Search, Settings2, Trash2, Users, X } from "lucide-react";
import type { CSSProperties, Dispatch, SetStateAction } from "react";
import type { KnowledgeEntity, LayoutPreset, Note, PlotScene, Relation, StudioAsset, StudioData, StudioTask, TimelineEvent } from "./types";

type Props = {
  data: StudioData;
  storyId: string | null;
  onDataChange: Dispatch<SetStateAction<StudioData>>;
  onStoryChange: (storyId: string) => void;
  onNewNote: () => void;
  onEditNote: (note: Note) => void;
};

type View = "overview" | "relations" | "geography" | "plot" | "timeline" | "knowledge" | "ideas" | "gallery";
type GraphNode = { id: string; label: string; kind: string };

const views: Array<{ id: View; label: string; icon: typeof Network }> = [
  { id: "overview", label: "Обзор", icon: PanelsTopLeft },
  { id: "relations", label: "Отношения", icon: Users },
  { id: "geography", label: "Карта мира", icon: MapIcon },
  { id: "plot", label: "Сюжет", icon: GitBranch },
  { id: "timeline", label: "Время", icon: CalendarDays },
  { id: "knowledge", label: "Граф знаний", icon: Network },
  { id: "ideas", label: "Идеи", icon: Lightbulb },
  { id: "gallery", label: "Галерея", icon: ImageIcon }
];

const presets: Array<{ name: string; visible: string[] }> = [
  { name: "Написание", visible: ["main", "notes", "tasks"] },
  { name: "Персонажи", visible: ["main", "notes", "tasks"] },
  { name: "Сюжет", visible: ["main", "notes", "tasks"] },
  { name: "Редактирование", visible: ["main", "notes", "tasks"] },
  { name: "Карта мира", visible: ["main", "notes"] }
];

function uid() { return Math.random().toString(36).slice(2, 10); }

export default function StudioWorkspace({ data, storyId, onDataChange, onStoryChange, onNewNote, onEditNote }: Props) {
  const [view, setView] = useState<View>("overview");
  const [search, setSearch] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDue, setTaskDue] = useState("");
  const [selectedNodeId, setSelectedNodeId] = useState("");
  const [mapAssetId, setMapAssetId] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [showArchived, setShowArchived] = useState(false);
  const story = data.stories.find(item => item.id === storyId);
  const storyNotes = data.notes.filter(item => item.storyId === (storyId ?? ""));
  const tasks = (data.tasks ?? []).filter(item => !item.storyId || item.storyId === storyId);
  const scenes = (data.scenes ?? []).filter(item => item.storyId === storyId);
  const events = (data.timelineEvents ?? []).filter(item => item.storyId === storyId);
  const entities = (data.entities ?? []).filter(item => item.storyId === storyId && !item.archived);
  const characters = data.characters.filter(item => item.storyId === storyId && !item.baseCharacterId);
  const relations = (data.relations ?? []).filter(item => item.storyId === storyId && !item.hidden);
  const assets = (data.assets ?? []).filter(item => !item.storyId || item.storyId === storyId);
  const layout = (data.layouts ?? []).find(item => item.storyId === storyId && item.name === "Рабочая среда");
  const panelState = layout?.panels ?? {};
  const visible = (key: string) => panelState[key]?.visible !== false;
  const mapLayout = (data.mapLayouts ?? []).find(item => item.storyId === storyId);
  const positions = mapLayout?.positions ?? {};

  const nodes: GraphNode[] = useMemo(() => {
    if (view === "relations") return [...characters.map(item => ({ id: item.id, label: item.name, kind: "Персонаж" })), ...entities.map(item => ({ id: item.id, label: item.title, kind: item.typeId }))];
    if (view === "geography") return entities.filter(item => /location|локац|место|город|страна/i.test(item.typeId + " " + item.title)).map(item => ({ id: item.id, label: item.title, kind: "Локация" }));
    if (view === "plot") return scenes.map(item => ({ id: item.id, label: item.title, kind: "Сцена" }));
    return entities.map(item => ({ id: item.id, label: item.title, kind: item.typeId }));
  }, [view, characters, entities, scenes]);

  const edges = useMemo(() => {
    if (view === "relations" || view === "knowledge") return relations.map(item => ({ from: item.fromEntityId, to: item.toEntityId, label: item.type }));
    if (view === "plot") return (data.choices ?? []).filter(item => scenes.some(scene => scene.id === item.sceneId) && item.targetSceneId).map(item => ({ from: item.sceneId, to: item.targetSceneId!, label: item.label }));
    return [];
  }, [view, relations, data.choices, scenes]);

  const filteredNotes = storyNotes.filter(note => Boolean(note.archivedAt) === showArchived && (note.title + " " + note.text + " " + note.category).toLowerCase().includes(search.toLowerCase()));
  const globalResults = search.trim() ? [
    ...data.notes.filter(item => (item.title + " " + item.text).toLowerCase().includes(search.toLowerCase())).map(item => ({ id: item.id, storyId: item.storyId, type: "note", label: item.title, detail: "Заметка или идея" })),
    ...data.characters.filter(item => (item.name + " " + item.role).toLowerCase().includes(search.toLowerCase())).map(item => ({ id: item.id, storyId: item.storyId, type: "character", label: item.name, detail: "Персонаж" })),
    ...(data.entities ?? []).filter(item => (item.title + " " + item.typeId).toLowerCase().includes(search.toLowerCase())).map(item => ({ id: item.id, storyId: item.storyId, type: "entity", label: item.title, detail: "Сущность мира" })),
    ...(data.scenes ?? []).filter(item => (item.title + " " + item.body).toLowerCase().includes(search.toLowerCase())).map(item => ({ id: item.id, storyId: item.storyId, type: "scene", label: item.title, detail: "Сцена" })),
    ...(data.timelineEvents ?? []).filter(item => (item.title + " " + (item.description ?? "")).toLowerCase().includes(search.toLowerCase())).map(item => ({ id: item.id, storyId: item.storyId, type: "event", label: item.title, detail: "Событие хронологии" })),
    ...(data.assets ?? []).filter(item => item.name.toLowerCase().includes(search.toLowerCase())).map(item => ({ id: item.id, storyId: item.storyId, type: "asset", label: item.name, detail: "Файл или изображение" }))
  ].slice(0, 10) : [];
  function openSearchResult(result: { id: string; type: string; storyId?: string }) {
    if (result.storyId) onStoryChange(result.storyId);
    if (result.type === "note") { const note = data.notes.find(item => item.id === result.id); if (note) { setView("ideas"); onEditNote(note); } }
    else if (result.type === "character") { setView("relations"); setSelectedNodeId(result.id); }
    else if (result.type === "entity") { setView("knowledge"); setSelectedNodeId(result.id); }
    else if (result.type === "scene") { setView("plot"); setSelectedNodeId(result.id); }
    else if (result.type === "event") setView("timeline");
    else if (result.type === "asset") setView("gallery");
  }
  function updateNote(noteId: string, patch: Partial<Note>) {
    onDataChange(prev => ({ ...prev, notes: prev.notes.map(note => note.id === noteId ? { ...note, ...patch } : note) }));
  }
  const doneTasks = tasks.filter(task => task.completed).length;
  const wordCount = scenes.reduce((sum, scene) => sum + (scene.body.match(/\S+/g)?.length ?? 0), 0);
  const progress = scenes.length ? Math.round(scenes.filter(scene => scene.status === "ready").length / scenes.length * 100) : 0;

  function saveLayout(next: Record<string, { visible: boolean; width?: number; position?: string }>) {
    if (!storyId) return;
    const entry: LayoutPreset = { id: layout?.id ?? uid(), storyId, name: "Рабочая среда", panels: { ...panelState, ...next } };
    onDataChange(prev => ({ ...prev, layouts: [...(prev.layouts ?? []).filter(item => !(item.storyId === storyId && item.name === "Рабочая среда")), entry] }));
  }
  function applyPreset(name: string) {
    const preset = presets.find(item => item.name === name);
    if (!preset || !storyId) return;
    const keys = ["main", "notes", "tasks"];
    const panels = Object.fromEntries(keys.map(key => [key, { visible: preset.visible.includes(key), width: key === "main" ? 68 : 32 }]));
    onDataChange(prev => ({ ...prev, layouts: [...(prev.layouts ?? []).filter(item => !(item.storyId === storyId && item.name === "Рабочая среда")), { id: layout?.id ?? uid(), storyId, name: "Рабочая среда", panels }] }));
    if (name === "Карта мира") setView("geography");
    if (name === "Персонажи") setView("relations");
    if (name === "Сюжет") setView("plot");
    if (name === "Редактирование") setView("ideas");
    if (name === "Написание") setView("overview");
  }
  function savePosition(id: string, axis: "x" | "y", value: number) {
    if (!storyId) return;
    const next = { ...positions, [id]: { ...(positions[id] ?? { x: 500, y: 240 }), [axis]: value } };
    const entry = { storyId, positions: next, zoom: mapLayout?.zoom ?? 1, updatedAt: new Date().toISOString() };
    onDataChange(prev => ({ ...prev, mapLayouts: [...(prev.mapLayouts ?? []).filter(item => item.storyId !== storyId), entry] }));
  }
  function addTask() {
    if (!taskTitle.trim()) return;
    const now = new Date().toISOString();
    const task: StudioTask = { id: uid(), storyId: storyId ?? undefined, title: taskTitle.trim(), dueAt: taskDue || undefined, completed: false, createdAt: now, updatedAt: now };
    onDataChange(prev => ({ ...prev, tasks: [...(prev.tasks ?? []), task] }));
    setTaskTitle(""); setTaskDue("");
  }
  function toggleTask(task: StudioTask) {
    onDataChange(prev => ({ ...prev, tasks: (prev.tasks ?? []).map(item => item.id === task.id ? { ...item, completed: !item.completed, updatedAt: new Date().toISOString() } : item) }));
  }
  function removeTask(id: string) { onDataChange(prev => ({ ...prev, tasks: (prev.tasks ?? []).filter(item => item.id !== id) })); }

  function renderGraph(background = false) {
    const placed = nodes.map((node, index) => {
      const angle = index / Math.max(nodes.length, 1) * Math.PI * 2 - Math.PI / 2;
      const fallback = { x: 350 + Math.cos(angle) * Math.min(230, 60 + nodes.length * 13), y: 220 + Math.sin(angle) * Math.min(150, 45 + nodes.length * 9) };
      return { ...node, point: positions[node.id] ?? fallback };
    });
    const byId = new Map<string, typeof placed[number]>(placed.map(node => [node.id, node] as const));
    return <svg className="studio-graph" viewBox="0 0 700 440" role="img" aria-label="Интерактивная схема связей">
      {background && mapAssetId && assets.find(asset => asset.id === mapAssetId)?.dataUrl && <image href={assets.find(asset => asset.id === mapAssetId)!.dataUrl} x="0" y="0" width="700" height="440" preserveAspectRatio="xMidYMid slice" opacity=".72"/>}
      {!background && <defs><pattern id="studio-dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r="1" fill="#77718a" opacity=".22"/></pattern></defs>}
      {!background && <rect width="700" height="440" fill="url(#studio-dots)"/>}
      {edges.map((edge, index) => { const a = byId.get(edge.from), b = byId.get(edge.to); return a && b ? <g key={index}><line x1={a.point.x} y1={a.point.y} x2={b.point.x} y2={b.point.y} stroke="#8f7ab8" strokeWidth="1.7" opacity=".72"/><text x={(a.point.x+b.point.x)/2} y={(a.point.y+b.point.y)/2-7} fill="#b9aacd" fontSize="10" textAnchor="middle">{edge.label}</text></g> : null; })}
      {placed.map(node => <g key={node.id} className={selectedNodeId === node.id ? "selected" : ""} onClick={() => setSelectedNodeId(node.id)} style={{ cursor: "pointer" }}>
        <circle cx={node.point.x} cy={node.point.y} r="23" fill={selectedNodeId === node.id ? "#755ba8" : "#292438"} stroke={selectedNodeId === node.id ? "#d1baff" : "#806e9e"} strokeWidth="2"/>
        <text x={node.point.x} y={node.point.y+4} textAnchor="middle" fill="#f3effa" fontSize="10">{node.label.slice(0,12)}</text>
      </g>)}
    </svg>;
  }

  if (!storyId || !story) return <div className="studio-workspace"><div className="studio-empty"><PanelsTopLeft size={30}/><h2>Выбери книгу</h2><p>Визуальная студия, заметки и рабочие раскладки привязаны к конкретному проекту.</p></div></div>;

  return <div className="studio-workspace">
    <div className="studio-heading"><div><span className="eyebrow">ЕДИНОЕ ПРОСТРАНСТВО</span><h2>{story.title}</h2><p>Карты, сюжет, хронология, заметки и задачи используют общие данные книги.</p></div><button className="secondary-button" onClick={() => setShowSettings(value => !value)}><Settings2 size={15}/> Настроить среду</button></div>
    <div className="studio-toolbar">
      <div className="studio-view-tabs">{views.map(item => <button key={item.id} className={view === item.id ? "active" : ""} onClick={() => setView(item.id)}><item.icon size={15}/><span>{item.label}</span></button>)}</div>
      <label className="studio-search"><Search size={15}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Поиск по всей книге..."/></label>
    </div>
    {search.trim() && <div className="studio-search-results">{globalResults.length ? globalResults.map(result => <button key={result.type + result.id} onClick={() => openSearchResult(result)}><b>{result.label}</b><small>{result.detail}</small></button>) : <p>Совпадений не найдено.</p>}</div>}
    {showSettings && <div className="studio-layout-settings"><div><b>Раскладки для этой книги</b><small>Выбери рабочий пресет или настрой панели вручную.</small></div><div className="studio-preset-list">{presets.map(item => <button key={item.name} onClick={() => applyPreset(item.name)}>{item.name}</button>)}</div><div className="studio-panel-toggles">{[["notes","Заметки"],["tasks","Задачи"]].map(([key,label]) => <label key={key}><input type="checkbox" checked={visible(key)} onChange={event => saveLayout({ [key]: { visible: event.target.checked } })}/>{label}</label>)}</div><label className="studio-width-control">Ширина основной панели <input type="range" min="45" max="78" value={panelState.main?.width ?? 60} onChange={event => saveLayout({ main: { visible: true, width: Number(event.target.value) } })}/><b>{panelState.main?.width ?? 60}%</b></label><button className="icon-button" onClick={() => setShowSettings(false)} aria-label="Закрыть настройки"><X size={15}/></button></div>}
    <div className="studio-columns" style={{ gridTemplateColumns: visible("notes") && visible("tasks") ? `minmax(0, ${(panelState.main?.width ?? 60) / 10}fr) minmax(185px, 1fr) minmax(185px, 1fr)` : visible("notes") || visible("tasks") ? `minmax(0, ${(panelState.main?.width ?? 68) / 10}fr) minmax(220px, 1fr)` : "minmax(0, 1fr)" }}>
      <section className="studio-main-panel" style={{ "--studio-main-width": `${panelState.main?.width ?? 68}%` } as CSSProperties}>
        {view === "overview" && <div className="studio-overview">
          <div className="studio-stat-grid"><div><span>Сцены</span><b>{scenes.length}</b><small>{scenes.filter(item => item.status === "ready").length} готовы</small></div><div><span>Слова</span><b>{wordCount.toLocaleString("ru-RU")}</b><small>в сценах книги</small></div><div><span>Персонажи</span><b>{characters.length}</b><small>{entities.length} сущностей мира</small></div><div><span>Задачи</span><b>{doneTasks}/{tasks.length}</b><small>выполнено</small></div></div>
          <div className="studio-progress"><div><b>Готовность сцен</b><strong>{progress}%</strong></div><div className="studio-progress-track"><span style={{ width: `${progress}%` }}/></div></div><div className="studio-activity"><b>Недавняя работа</b>{(data.auditLog ?? []).filter(item => item.storyId === storyId).slice(-5).reverse().map(item => <div key={item.id}><span>{item.summary}</span><small>{new Date(item.createdAt).toLocaleString("ru-RU")}</small></div>)}{!(data.auditLog ?? []).some(item => item.storyId === storyId) && <small>История действий появится здесь по мере работы над книгой.</small>}</div>
          <div className="studio-overview-grid"><button onClick={() => setView("relations")}><Users/><b>Карта отношений</b><small>Персонажи и связи</small></button><button onClick={() => setView("geography")}><MapIcon/><b>География мира</b><small>Локации и метки</small></button><button onClick={() => setView("plot")}><GitBranch/><b>Карта сюжета</b><small>Сцены и переходы</small></button><button onClick={() => setView("timeline")}><CalendarDays/><b>Хронология</b><small>События во времени</small></button><button onClick={() => setView("knowledge")}><Network/><b>Граф знаний</b><small>Сущности и отношения</small></button><button onClick={() => setView("ideas")}><Lightbulb/><b>Идеи и заметки</b><small>Рабочие материалы</small></button></div>
        </div>}
        {(view === "relations" || view === "geography" || view === "plot" || view === "knowledge") && <div className="studio-visual-view">
          <div className="studio-view-heading"><div><h3>{views.find(item => item.id === view)?.label}</h3><p>{view === "relations" ? "Связи персонажей и сущностей." : view === "geography" ? "Расположение локаций на загруженной карте или свободном поле." : view === "plot" ? "Сцены и переходы строятся из сюжетных данных." : "Единый граф сущностей и отношений книги."}</p></div><span>{nodes.length} узлов · {edges.length} связей</span></div>
          {view === "geography" && <div className="studio-map-select"><label>Фоновая карта<select value={mapAssetId} onChange={event => setMapAssetId(event.target.value)}><option value="">Без фона — свободная карта</option>{assets.filter(asset => asset.mimeType.startsWith("image/")).map(asset => <option key={asset.id} value={asset.id}>{asset.name}</option>)}</select></label><small>Добавь локации в энциклопедии мира, затем выбери их на карте и настрой положение.</small></div>}
          {nodes.length ? renderGraph(view === "geography") : <div className="studio-empty"><Network size={26}/><b>Пока нечего отображать</b><p>{view === "plot" ? "Создай сцены и переходы в редакторе сюжета." : view === "geography" ? "Добавь сущности типа «Локация» в энциклопедию мира." : "Добавь персонажей, сущности и связи — они появятся здесь автоматически."}</p></div>}
          {selectedNodeId && nodes.some(node => node.id === selectedNodeId) && <div className="studio-node-controls"><b>{nodes.find(node => node.id === selectedNodeId)?.label}</b><label>X <input type="range" min="30" max="670" value={positions[selectedNodeId]?.x ?? 350} onChange={event => savePosition(selectedNodeId,"x",Number(event.target.value))}/></label><label>Y <input type="range" min="30" max="410" value={positions[selectedNodeId]?.y ?? 220} onChange={event => savePosition(selectedNodeId,"y",Number(event.target.value))}/></label><button className="icon-button" onClick={() => setSelectedNodeId("")}><X size={14}/></button></div>}
          <small className="studio-hint">Положение узлов сохраняется отдельно для этой книги и используется в визуальных схемах.</small>
        </div>}
        {view === "timeline" && <div className="studio-timeline-view"><div className="studio-view-heading"><div><h3>Временная линия</h3><p>События текущей книги и выбранной вселенной.</p></div><span>{events.length} событий</span></div>{events.length ? [...events].sort((a,b) => (a.dateValue ?? "").localeCompare(b.dateValue ?? "")).map((event: TimelineEvent) => <div className="studio-timeline-item" key={event.id}><span/><div><b>{event.title}</b><small>{event.dateValue || "Дата не указана"} · {event.datePrecision === "approximate" ? "примерно" : event.datePrecision === "range" ? "диапазон" : event.datePrecision === "unknown" ? "неизвестно" : "точная дата"}</small><p>{event.description}</p></div></div>) : <div className="studio-empty"><CalendarDays/><b>Хронология пока пуста</b><p>Добавь события в разделе хронологии книги.</p></div>}</div>}
        {view === "ideas" && <div className="studio-ideas-view"><div className="studio-view-heading"><div><h3>Идеи и заметки</h3><p>Материалы книги можно искать, закреплять и связывать с другими объектами.</p></div><div className="studio-note-actions"><button className="secondary-button" onClick={() => setShowArchived(value => !value)}>{showArchived ? "Активные" : "Архив"}</button><button className="primary-button" onClick={onNewNote}><Plus size={15}/> Новая заметка</button></div></div><div className="studio-note-grid">{filteredNotes.map(note => <article key={note.id} className="studio-note-card"><div><span>{note.kind === "idea" ? "ИДЕЯ" : note.category}</span><button className="studio-note-archive" onClick={() => updateNote(note.id,{ pinned: !note.pinned })}>{note.pinned ? "Открепить" : "Закрепить"}</button><button className="studio-note-archive" onClick={() => updateNote(note.id,{ archivedAt: note.archivedAt ? undefined : new Date().toISOString() })}>{note.archivedAt ? "Вернуть" : "В архив"}</button></div><button onClick={() => onEditNote(note)}><h4>{note.title}</h4><p>{note.text}</p><small>{note.tags?.join(" · ") || "Без тегов"}</small></button>
          <details className="studio-note-links"><summary>Связи с материалами</summary>
            <label>Персонаж / сущность<select value={note.linkedEntityIds?.[0] ?? ""} onChange={event => updateNote(note.id,{ linkedEntityIds: event.target.value ? [event.target.value] : [] })}><option value="">Не связано</option>{[...characters.map(item => ({id:item.id,label:item.name})),...entities.map(item => ({id:item.id,label:item.title}))].map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
            <label>Сцена<select value={note.linkedSceneId ?? ""} onChange={event => updateNote(note.id,{ linkedSceneId: event.target.value || undefined })}><option value="">Не связано</option>{scenes.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
            <label>Событие<select value={note.linkedTimelineEventIds?.[0] ?? ""} onChange={event => updateNote(note.id,{ linkedTimelineEventIds: event.target.value ? [event.target.value] : [] })}><option value="">Не связано</option>{events.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
          </details></article>)}{!filteredNotes.length && <div className="studio-empty"><Lightbulb/><b>Заметок пока нет</b><p>Создай первую идею или заметку — она появится и в общей библиотеке.</p><button className="secondary-button" onClick={onNewNote}>Создать заметку</button></div>}</div></div>}
        {view === "gallery" && <div className="studio-gallery-view"><div className="studio-view-heading"><div><h3>Галерея книги</h3><p>Изображения из общей библиотеки материалов.</p></div><span>{assets.filter(item => item.mimeType.startsWith("image/")).length} изображений</span></div><div className="studio-gallery-grid">{assets.filter(item => item.mimeType.startsWith("image/")).map((asset: StudioAsset) => <figure key={asset.id}><img src={asset.dataUrl} alt={asset.name}/><figcaption>{asset.name}</figcaption></figure>)}</div>{!assets.some(item => item.mimeType.startsWith("image/")) && <div className="studio-empty"><ImageIcon/><b>Галерея пока пуста</b><p>Добавь изображения в разделе «Иллюстрации» — они автоматически появятся здесь.</p></div>}</div>}
      </section>
      {visible("notes") && <aside className="studio-side-panel"><div className="studio-side-heading"><b>Заметки</b><button onClick={onNewNote} aria-label="Добавить заметку"><Plus size={15}/></button></div>{filteredNotes.slice(0,6).map(note => <button className="studio-side-note" key={note.id} onClick={() => onEditNote(note)}><b>{note.title}</b><small>{note.category}</small></button>)}{!filteredNotes.length && <p className="studio-side-empty">Здесь появятся последние заметки книги.</p>}<button className="studio-text-action" onClick={() => setView("ideas")}>Все заметки →</button></aside>}
      {visible("tasks") && <aside className="studio-side-panel studio-task-panel"><div className="studio-side-heading"><b>Задачи</b><span>{doneTasks}/{tasks.length}</span></div><form className="studio-task-form" onSubmit={event => { event.preventDefault(); addTask(); }}><input value={taskTitle} onChange={event => setTaskTitle(event.target.value)} placeholder="Новая задача..." aria-label="Название задачи"/><div><input type="date" value={taskDue} onChange={event => setTaskDue(event.target.value)} aria-label="Срок задачи"/><button type="submit" disabled={!taskTitle.trim()}><Plus size={15}/></button></div></form><div className="studio-task-list">{tasks.map(task => <div className={task.completed ? "completed" : ""} key={task.id}><button className="studio-task-check" onClick={() => toggleTask(task)} aria-label={task.completed ? "Вернуть задачу" : "Завершить задачу"}>{task.completed ? <Check size={14}/> : <Circle size={14}/>}</button><span><b>{task.title}</b>{task.dueAt && <small><Clock3 size={11}/>{task.dueAt}</small>}</span><button className="studio-task-delete" onClick={() => removeTask(task.id)} aria-label="Удалить задачу"><Trash2 size={13}/></button></div>)}</div></aside>}
    </div>
  </div>;
}
