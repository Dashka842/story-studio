import { useEffect, useMemo, useState } from "react";
import {
  BookOpen, Users, GitBranch, Globe2, Lightbulb, Image, Settings,
  Search, Plus, ChevronDown, Sparkles, PanelLeftClose, Menu,
  MoreHorizontal, Clock3, ArrowUpRight, X, Save, Trash2, Library,
  LayoutDashboard, FileText, Bot
} from "lucide-react";
import Assistant from "./Assistant";
import type { Character, Note, Story } from "./types";
import { loadData, saveData } from "./storage";

type Section = "overview" | "stories" | "characters" | "ideas" | "commonNotes" | "commonIdeas" | "trash" | "world" | "plot" | "assets" | "assistant" | "settings";

const navItems: { id: Section; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Обзор", icon: LayoutDashboard },
  { id: "stories", label: "Истории", icon: BookOpen },
  { id: "characters", label: "Персонажи", icon: Users },
  { id: "plot", label: "Сюжет и ветвления", icon: GitBranch },
  { id: "world", label: "Энциклопедия мира", icon: Globe2 },
  { id: "ideas", label: "Идеи и заметки", icon: Lightbulb },
  { id: "commonIdeas", label: "Общие идеи", icon: Sparkles },
  { id: "commonNotes", label: "Общие заметки", icon: FileText },
  { id: "trash", label: "Корзина", icon: Trash2 },
  { id: "assets", label: "Иллюстрации", icon: Image },
  { id: "assistant", label: "ИИ-помощник", icon: Bot },
];

const sectionTitles: Record<Section, string> = {
  overview: "Рабочее пространство",
  stories: "Мои истории",
  characters: "Персонажи",
  plot: "Сюжет и ветвления",
  world: "Энциклопедия мира",
  ideas: "Идеи и заметки",
  commonIdeas: "Общие идеи",
  commonNotes: "Общие заметки",
  trash: "Корзина",
  assets: "Иллюстрации",
  assistant: "ИИ-помощник",
  settings: "Настройки",
};

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

export default function App() {
  const [data, setData] = useState(loadData);
  const [section, setSection] = useState<Section>("overview");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState<"story" | "character" | "note" | null>(null);
  const [editingStory, setEditingStory] = useState<Story | null>(null);
  const [editingCharacter, setEditingCharacter] = useState<Character | null>(null);
  const [editingNote, setEditingNote] = useState<Note | null>(null);

  useEffect(() => saveData(data), [data]);

  const activeStory = data.stories[0];
  const filteredStories = useMemo(
    () => data.stories.filter(s => `${s.title} ${s.genre} ${s.description}`.toLowerCase().includes(query.toLowerCase())),
    [data.stories, query]
  );

  function openStory(story?: Story) {
    setEditingStory(story ?? null);
    setModal("story");
  }
  function openCharacter(character?: Character) {
    setEditingCharacter(character ?? null);
    setModal("character");
  }
  function openNote(note?: Note) {
    setEditingNote(note ?? null);
    setModal("note");
  }
  function closeModal() {
    setModal(null);
    setEditingStory(null);
    setEditingCharacter(null);
    setEditingNote(null);
  }

  function saveStory(form: Omit<Story, "id" | "updatedAt">) {
    setData(prev => ({
      ...prev,
      stories: editingStory
        ? prev.stories.map(s => s.id === editingStory.id ? { ...s, ...form, updatedAt: "Только что" } : s)
        : [{ ...form, id: uid(), updatedAt: "Только что" }, ...prev.stories]
    }));
    closeModal();
  }
  function saveCharacter(form: Omit<Character, "id">) {
    setData(prev => ({
      ...prev,
      characters: editingCharacter
        ? prev.characters.map(c => c.id === editingCharacter.id ? { ...c, ...form } : c)
        : [{ ...form, id: uid() }, ...prev.characters]
    }));
    closeModal();
  }
  function saveNote(form: Omit<Note, "id">) {
    setData(prev => ({
      ...prev,
      notes: editingNote?.id
        ? prev.notes.map(n => n.id === editingNote.id ? { ...n, ...form } : n)
        : [{ ...form, id: uid() }, ...prev.notes]
    }));
    closeModal();
  }

  function deleteStory(id: string) {
    if (!confirm("Переместить историю в корзину? Связанные персонажи и заметки останутся без привязки.")) return;
    setData(prev => { const item = prev.stories.find(x => x.id === id); if (!item) return prev; return {
      ...prev,
      trash: [{ id: uid(), type: "story", title: item.title, deletedAt: new Date().toISOString(), payload: item }, ...prev.trash],
      stories: prev.stories.filter(x => x.id !== id),
    }; });
    closeModal();
  }
  function deleteCharacter(id: string) {
    if (!confirm("Переместить персонажа в корзину?")) return;
    setData(prev => { const item = prev.characters.find(x => x.id === id); if (!item) return prev; return { ...prev, trash: [{ id: uid(), type: "character", title: item.name, deletedAt: new Date().toISOString(), payload: item }, ...prev.trash], characters: prev.characters.filter(x => x.id !== id) }; });
    closeModal();
  }
  function deleteNote(id: string) {
    if (!confirm("Переместить заметку в корзину?")) return;
    setData(prev => { const item = prev.notes.find(x => x.id === id); if (!item) return prev; return { ...prev, trash: [{ id: uid(), type: "note", title: item.title, deletedAt: new Date().toISOString(), payload: item }, ...prev.trash], notes: prev.notes.filter(x => x.id !== id) }; });
    closeModal();
  }

  return (
    <div className="app-shell">
      {mobileOpen && <button className="mobile-scrim" aria-label="Закрыть меню" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark"><Library size={19} /></div>
          <div><strong>Story Studio</strong><span>Творческая мастерская</span></div>
          <button className="icon-button collapse-button" onClick={() => setMobileOpen(false)} aria-label="Закрыть меню"><PanelLeftClose size={17}/></button>
        </div>
        <button className="workspace-switch">
          <span className="workspace-avatar">S</span>
          <span className="workspace-copy"><b>Моя студия</b><small>Личное пространство</small></span>
          <ChevronDown size={15} />
        </button>
        <div className="nav-caption">РАБОЧЕЕ ПРОСТРАНСТВО</div>
        <nav className="main-nav">
          {navItems.map(item => {
            const Icon = item.icon;
            return <button key={item.id} className={`nav-item ${section === item.id ? "active" : ""}`} onClick={() => { setSection(item.id); setMobileOpen(false); }}>
              <Icon size={17}/><span>{item.label}</span>
              {item.id === "characters" && <em>{data.characters.length}</em>}
            </button>;
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="storage-card">
            <div className="storage-icon"><Sparkles size={16}/></div>
            <div><b>Твоя мастерская</b><p>Идеи превращаются в истории.</p></div>
          </div>
          <button className={`nav-item ${section === "settings" ? "active" : ""}`} onClick={() => { setSection("settings"); setMobileOpen(false); }}><Settings size={17}/><span>Настройки</span></button>
          <div className="profile-row"><div className="profile-avatar">А</div><div><b>Автор</b><small>Личный аккаунт</small></div><MoreHorizontal size={18}/></div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu-button" onClick={() => setMobileOpen(true)} aria-label="Открыть меню"><Menu size={19}/></button>
            <span className="breadcrumb">Моя студия</span><span className="crumb-sep">/</span><b>{sectionTitles[section]}</b>
          </div>
          <div className="topbar-right">
            <label className="search-box"><Search size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Поиск по студии..."/><kbd>⌘ K</kbd></label>
            <div className="top-avatar">А</div>
          </div>
        </header>

        <div className="content">
          {section === "overview" && <Overview data={data} onNavigate={setSection} onNewStory={() => openStory()} onNewCharacter={() => openCharacter()} onNewNote={() => openNote()} onOpenStory={openStory}/>}
          {section === "stories" && <Stories stories={filteredStories} onNew={() => openStory()} onEdit={openStory}/>}
          {section === "characters" && <Characters characters={data.characters} stories={data.stories} onNew={() => openCharacter()} onEdit={openCharacter}/>}
          {section === "ideas" && <Ideas notes={data.notes} stories={data.stories} onNew={() => openNote()} onEdit={openNote}/>}
          {section === "commonIdeas" && <Ideas notes={data.notes.filter(n => !n.storyId && n.kind === "idea")} stories={data.stories} onNew={() => { setEditingNote({ id: "", title: "", text: "", category: "Идея", storyId: "", kind: "idea" }); setModal("note"); }} onEdit={openNote}/>}
          {section === "commonNotes" && <Ideas notes={data.notes.filter(n => !n.storyId && n.kind !== "idea")} stories={data.stories} onNew={() => { setEditingNote({ id: "", title: "", text: "", category: "Заметка", storyId: "", kind: "note" }); setModal("note"); }} onEdit={openNote}/>}
          {section === "trash" && <TrashPage entries={data.trash} onRestore={entry => setData(prev => { const payload = entry.payload as any; const next = { ...prev, trash: prev.trash.filter(x => x.id !== entry.id) }; if (entry.type === "story") next.stories = [payload, ...prev.stories]; else if (entry.type === "character") next.characters = [payload, ...prev.characters]; else next.notes = [payload, ...prev.notes]; return next; })} onPermanentDelete={id => setData(prev => { const entry = prev.trash.find(x => x.id === id); return { ...prev, trash: prev.trash.filter(x => x.id !== id), ...(entry?.type === "story" ? { characters: prev.characters.map(x => x.storyId === (entry.payload as Story).id ? { ...x, storyId: "" } : x), notes: prev.notes.map(x => x.storyId === (entry.payload as Story).id ? { ...x, storyId: "" } : x) } : {}) }; })}/>}
          {section === "plot" && <Placeholder icon={GitBranch} title="Сюжетный редактор" description="Здесь появится визуальная карта сцен, выборов, условий и концовок." detail="На следующем этапе добавим редактор ветвлений на основе React Flow."/>}
          {section === "world" && <Placeholder icon={Globe2} title="Энциклопедия мира" description="Собирай в одном месте страны, города, правила магии, исторические события и локации." detail="Раздел будет связан с историями и персонажами."/>}
          {section === "assets" && <Placeholder icon={Image} title="Библиотека иллюстраций" description="Портреты героев, фоны сцен, предметы и визуальные референсы." detail="Позже добавим загрузку изображений и привязку к персонажам и сценам."/>}
          {section === "assistant" && <Assistant data={data} onDataChange={setData}/> }
          {section === "settings" && <SettingsPage onExport={() => {
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a"); a.href = url; a.download = "story-studio-backup.json"; a.click(); URL.revokeObjectURL(url);
          }} onImport={(file) => { const reader = new FileReader(); reader.onload = () => { try { const parsed = JSON.parse(String(reader.result)); if (!parsed || !Array.isArray(parsed.stories) || !Array.isArray(parsed.characters) || !Array.isArray(parsed.notes)) throw new Error("Неверный формат"); setData({ ...parsed, chats: Array.isArray(parsed.chats) ? parsed.chats : [], trash: Array.isArray(parsed.trash) ? parsed.trash : [], notes: parsed.notes.map((n: Note) => ({ ...n, kind: n.kind ?? (n.category === "Идея" ? "idea" : "note") })) }); alert("Резервная копия успешно импортирована."); } catch { alert("Не удалось импортировать файл. Выбери резервную копию Story Studio в формате JSON."); } }; reader.readAsText(file); }} onReset={() => { if (confirm("Вернуть демонстрационные данные? Текущие данные будут заменены.")) setData((awaitlessInitial())); }}/>}
        </div>
      </main>

      {modal && <Modal title={modal === "story" ? (editingStory ? "Редактировать историю" : "Новая история") : modal === "character" ? (editingCharacter ? "Редактировать персонажа" : "Новый персонаж") : (editingNote?.id ? "Редактировать заметку" : "Новая заметка")} onClose={closeModal}>
        {modal === "story" && <StoryForm initial={editingStory} onSave={saveStory} onCancel={closeModal} onDelete={editingStory ? () => deleteStory(editingStory.id) : undefined}/>}
        {modal === "character" && <CharacterForm initial={editingCharacter} stories={data.stories} onSave={saveCharacter} onCancel={closeModal} onDelete={editingCharacter ? () => deleteCharacter(editingCharacter.id) : undefined}/>}
        {modal === "note" && <NoteForm initial={editingNote} stories={data.stories} onSave={saveNote} onCancel={closeModal} onDelete={editingNote?.id ? () => deleteNote(editingNote.id) : undefined}/>}
      </Modal>}
    </div>
  );
}

function awaitlessInitial() {
  return {
    stories: [{ id: "story-demo", title: "Вторая жизнь злодейки", genre: "Романтическое фэнтези", status: "В разработке" as const, description: "Героиня попадает в тело персонажа, которому по оригинальному сюжету суждено погибнуть. После первой смерти история начинается заново — но мир уже изменился.", updatedAt: "Сегодня" }],
    characters: [],
    notes: [],
    chats: [],
    trash: []
  };
}

function PageHeading({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description: string; action?: React.ReactNode }) {
  return <div className="page-heading"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1><p>{description}</p></div>{action}</div>;
}

function Overview({ data, onNavigate, onNewStory, onNewCharacter, onNewNote, onOpenStory }: {
  data: ReturnType<typeof loadData>; onNavigate: (s: Section) => void; onNewStory: () => void; onNewCharacter: () => void; onNewNote: () => void; onOpenStory: (s: Story) => void;
}) {
  return <>
    <div className="welcome-banner">
      <div className="welcome-orb orb-one"/><div className="welcome-orb orb-two"/>
      <div className="welcome-content"><div className="welcome-label"><Sparkles size={14}/> ТВОРЧЕСКОЕ ПРОСТРАНСТВО</div><h1>Каждая история<br/><span>начинается с идеи.</span></h1><p>Собирай миры, создавай персонажей и выстраивай сюжеты — всё в одном месте.</p><button className="primary-button" onClick={onNewStory}><Plus size={16}/> Создать историю</button></div>
      <div className="welcome-art"><div className="art-ring ring-a"/><div className="art-ring ring-b"/><div className="art-book"><BookOpen size={52}/><span>STORY<br/>STUDIO</span></div><div className="art-star star-a">✦</div><div className="art-star star-b">✧</div></div>
    </div>
    <div className="section-title-row"><div><h2>Твоя студия</h2><p>Краткая сводка творческих проектов</p></div><button className="text-button" onClick={() => onNavigate("stories")}>Все проекты <ArrowUpRight size={15}/></button></div>
    <div className="stats-grid">
      <StatCard icon={BookOpen} label="Истории" value={data.stories.length.toString()} tint="violet"/>
      <StatCard icon={Users} label="Персонажи" value={data.characters.length.toString()} tint="blue"/>
      <StatCard icon={GitBranch} label="Сюжетные линии" value="—" tint="amber"/>
      <StatCard icon={Lightbulb} label="Идеи и заметки" value={data.notes.length.toString()} tint="green"/>
    </div>
    <div className="dashboard-grid">
      <section className="panel projects-panel"><div className="panel-heading"><div><h3>Недавние истории</h3><p>Продолжи работу над проектом</p></div><button className="icon-button" onClick={() => onNavigate("stories")}><ArrowUpRight size={17}/></button></div>
        <div className="project-list">{data.stories.slice(0,3).map((story,i) => <button className="project-row" key={story.id} onClick={() => onOpenStory(story)}><div className={`project-cover cover-${i%3}`}><BookOpen size={22}/></div><div className="project-info"><b>{story.title}</b><span>{story.genre}</span><small><Clock3 size={12}/> {story.updatedAt}</small></div><span className={`status-pill ${story.status === "Завершена" ? "done" : story.status === "Идея" ? "idea" : ""}`}>{story.status}</span><ArrowUpRight className="row-arrow" size={16}/></button>)}</div>
      </section>
      <section className="panel quick-panel"><div className="panel-heading"><div><h3>Быстрое создание</h3><p>Добавь новый материал</p></div></div>
        <button className="quick-action" onClick={onNewCharacter}><span className="quick-icon q-blue"><Users size={17}/></span><span><b>Новый персонаж</b><small>Создать карточку героя</small></span><Plus size={16}/></button>
        <button className="quick-action" onClick={onNewNote}><span className="quick-icon q-amber"><Lightbulb size={17}/></span><span><b>Новая идея</b><small>Сохранить задумку</small></span><Plus size={16}/></button>
        <button className="quick-action" onClick={() => onNavigate("plot")}><span className="quick-icon q-violet"><GitBranch size={17}/></span><span><b>Сюжетная карта</b><small>Продумать развитие событий</small></span><ArrowUpRight size={16}/></button>
      </section>
    </div>
    <div className="tip-card"><div className="tip-icon"><Sparkles size={17}/></div><div><b>Совет для автора</b><p>Начни с конфликта: чего хочет главный герой, что ему мешает и какую цену он готов заплатить?</p></div><span>✦</span></div>
  </>;
}

function StatCard({ icon: Icon, label, value, tint }: { icon: typeof BookOpen; label: string; value: string; tint: string }) {
  return <div className="stat-card"><div className={`stat-icon ${tint}`}><Icon size={18}/></div><div><strong>{value}</strong><span>{label}</span></div></div>;
}

function Stories({ stories, onNew, onEdit }: { stories: Story[]; onNew: () => void; onEdit: (s: Story) => void }) {
  return <><PageHeading eyebrow="БИБЛИОТЕКА ПРОЕКТОВ" title="Мои истории" description="Все твои книги, новеллы и творческие задумки." action={<button className="primary-button" onClick={onNew}><Plus size={16}/> Новая история</button>}/>
    {stories.length ? <div className="story-grid">{stories.map((s,i)=><button className="story-card" key={s.id} onClick={()=>onEdit(s)}><div className={`story-card-art art-${i%3}`}><BookOpen size={32}/><span>{s.genre}</span></div><div className="story-card-body"><div className="card-topline"><span className={`status-pill ${s.status==="Идея"?"idea":s.status==="Завершена"?"done":""}`}>{s.status}</span><MoreHorizontal size={17}/></div><h3>{s.title}</h3><p>{s.description}</p><div className="card-footer"><span><Clock3 size={12}/> {s.updatedAt}</span><ArrowUpRight size={15}/></div></div></button>)}</div> : <EmptyState title="Ничего не найдено" text="Попробуй изменить поисковый запрос или создай новую историю."/>}
  </>;
}

function Characters({ characters, stories, onNew, onEdit }: { characters: Character[]; stories: Story[]; onNew: () => void; onEdit: (c: Character) => void }) {
  return <><PageHeading eyebrow="БАЗА ПЕРСОНАЖЕЙ" title="Персонажи" description="Создавай многогранных героев, раскрывай их мотивы и связывай с историями." action={<button className="primary-button" onClick={onNew}><Plus size={16}/> Новый персонаж</button>}/>
    {characters.length ? <div className="character-grid">{characters.map((c,i)=><button className="character-card" key={c.id} onClick={()=>onEdit(c)}><div className={`character-monogram mono-${i%4}`}>{c.name.split(" ").map(x=>x[0]).slice(0,2).join("")}</div><div className="character-body"><span className="character-role">{c.role}</span><h3>{c.name}</h3><p>{c.traits}</p><div className="character-story"><BookOpen size={12}/>{stories.find(s=>s.id===c.storyId)?.title ?? "Без привязки к истории"}</div></div><ArrowUpRight className="character-arrow" size={16}/></button>)}</div> : <EmptyState title="Пока нет персонажей" text="Добавь первого героя и начни собирать его биографию, характер и секреты."/>}
  </>;
}

function Ideas({ notes, stories, onNew, onEdit }: { notes: Note[]; stories: Story[]; onNew: () => void; onEdit: (n: Note) => void }) {
  return <><PageHeading eyebrow="БЛОКНОТ АВТОРА" title="Идеи и заметки" description="Сохраняй внезапные идеи, сцены, сюжетные повороты и вопросы." action={<button className="primary-button" onClick={onNew}><Plus size={16}/> Новая заметка</button>}/>
    {notes.length ? <div className="notes-grid">{notes.map((n,i)=><button className={`note-card note-${i%3}`} key={n.id} onClick={()=>onEdit(n)}><div className="note-meta"><span>{n.category}</span><FileText size={16}/></div><h3>{n.title}</h3><p>{n.text}</p><small>{stories.find(s=>s.id===n.storyId)?.title ?? "Общая заметка"}</small></button>)}</div> : <EmptyState title="Заметок пока нет" text="Сохрани первую идею, чтобы не потерять её."/>}
  </>;
}


function TrashPage({ entries, onRestore, onPermanentDelete }: { entries: import("./types").TrashEntry[]; onRestore: (entry: import("./types").TrashEntry) => void; onPermanentDelete: (id: string) => void }) {
  return <><PageHeading eyebrow="УПРАВЛЕНИЕ МАТЕРИАЛАМИ" title="Корзина" description="Удалённые материалы можно восстановить или удалить навсегда."/>
    {entries.length ? <div className="notes-grid">{entries.map(entry => <div className="note-card" key={entry.id}><div className="note-meta"><span>{entry.type === "story" ? "Книга" : entry.type === "character" ? "Персонаж" : "Заметка"}</span><Trash2 size={16}/></div><h3>{entry.title}</h3><p>Удалено: {new Date(entry.deletedAt).toLocaleString("ru-RU")}</p><div className="settings-actions"><button className="secondary-button" onClick={() => onRestore(entry)}>Восстановить</button><button className="secondary-button danger-button" onClick={() => { if (confirm("Удалить навсегда? Это действие нельзя отменить.")) onPermanentDelete(entry.id); }}>Удалить навсегда</button></div></div>)}</div> : <EmptyState title="Корзина пуста" text="Удалённые книги, персонажи и заметки будут появляться здесь."/>}
  </>;
}

function Placeholder({ icon: Icon, title, description, detail }: { icon: typeof BookOpen; title: string; description: string; detail: string }) {
  return <div className="placeholder-wrap"><div className="placeholder-card"><div className="placeholder-icon"><Icon size={25}/></div><div className="eyebrow">РАЗДЕЛ В РАЗРАБОТКЕ</div><h1>{title}</h1><p>{description}</p><div className="placeholder-detail"><Sparkles size={15}/>{detail}</div></div></div>;
}
function EmptyState({ title, text }: { title: string; text: string }) {
  return <div className="empty-state"><div><BookOpen size={23}/></div><h3>{title}</h3><p>{text}</p></div>;
}
function SettingsPage({ onExport, onImport, onReset }: { onExport: () => void; onImport: (file: File) => void; onReset: () => void }) {
  return <><PageHeading eyebrow="ПАРАМЕТРЫ СТУДИИ" title="Настройки" description="Управление данными и рабочим пространством."/><div className="settings-list"><div className="settings-row"><div><b>Резервная копия</b><p>Скачать все истории, персонажей и заметки в JSON.</p></div><div className="settings-actions"><button className="secondary-button" onClick={onExport}>Экспортировать данные</button><label className="secondary-button import-button">Импортировать JSON<input type="file" accept="application/json,.json" onChange={e => { const file=e.target.files?.[0]; if(file) onImport(file); e.currentTarget.value=""; }}/></label></div></div><div className="settings-row"><div><b>Демонстрационные данные</b><p>Вернуть начальный пример Story Studio.</p></div><button className="secondary-button danger-button" onClick={onReset}>Сбросить данные</button></div><div className="settings-row"><div><b>Хранение</b><p>Сейчас данные сохраняются в локальном хранилище этого браузера.</p></div><span className="local-badge">Локально</span></div></div></>;
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><div className="modal"><div className="modal-header"><h2>{title}</h2><button className="icon-button" onClick={onClose}><X size={18}/></button></div>{children}</div></div>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="form-field"><span>{label}</span>{children}</label>;
}
function StoryForm({ initial, onSave, onCancel, onDelete }: { initial: Story|null; onSave: (v: Omit<Story,"id"|"updatedAt">)=>void; onCancel: ()=>void; onDelete?: () => void }) {
  const [title,setTitle]=useState(initial?.title??""); const [genre,setGenre]=useState(initial?.genre??""); const [status,setStatus]=useState<Story["status"]>(initial?.status??"Идея"); const [description,setDescription]=useState(initial?.description??"");
  return <form onSubmit={e=>{e.preventDefault();if(title.trim())onSave({title:title.trim(),genre,status,description});}} className="form-body">
    <Field label="Название истории"><input autoFocus value={title} onChange={e=>setTitle(e.target.value)} placeholder="Например, Вторая жизнь злодейки" required/></Field>
    <Field label="Жанр"><input value={genre} onChange={e=>setGenre(e.target.value)} placeholder="Романтическое фэнтези"/></Field>
    <Field label="Статус"><select value={status} onChange={e=>setStatus(e.target.value as Story["status"])}><option>Идея</option><option>В разработке</option><option>Завершена</option></select></Field>
    <Field label="Краткое описание"><textarea value={description} onChange={e=>setDescription(e.target.value)} rows={4} placeholder="О чём эта история?"/></Field>
    <div className="form-actions">{onDelete && <button type="button" className="secondary-button danger-button" onClick={onDelete}><Trash2 size={14}/> Удалить</button>}<button type="button" className="secondary-button" onClick={onCancel}>Отмена</button><button className="primary-button"><Save size={15}/> Сохранить</button></div>
  </form>;
}
function CharacterForm({ initial, stories, onSave, onCancel, onDelete }: { initial: Character|null; stories: Story[]; onSave: (v: Omit<Character,"id">)=>void; onCancel: ()=>void; onDelete?: () => void }) {
  const [name,setName]=useState(initial?.name??""); const [role,setRole]=useState(initial?.role??""); const [storyId,setStoryId]=useState(initial?.storyId??stories[0]?.id??""); const [traits,setTraits]=useState(initial?.traits??""); const [notes,setNotes]=useState(initial?.notes??"");
  return <form onSubmit={e=>{e.preventDefault();if(name.trim())onSave({name:name.trim(),role,storyId,traits,notes});}} className="form-body">
    <Field label="Имя персонажа"><input autoFocus value={name} onChange={e=>setName(e.target.value)} placeholder="Имя и фамилия" required/></Field>
    <Field label="Роль в истории"><input value={role} onChange={e=>setRole(e.target.value)} placeholder="Главная героиня, антагонист..."/></Field>
    <Field label="История"><select value={storyId} onChange={e=>setStoryId(e.target.value)}><option value="">Без привязки</option>{stories.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></Field>
    <Field label="Черты характера"><textarea value={traits} onChange={e=>setTraits(e.target.value)} rows={2} placeholder="Например: решительная, скрытная, сострадательная"/></Field>
    <Field label="Биография, цели, страхи и секреты"><textarea value={notes} onChange={e=>setNotes(e.target.value)} rows={4} placeholder="Что движет персонажем? Чего он боится? Что скрывает?"/></Field>
    <div className="form-actions">{onDelete && <button type="button" className="secondary-button danger-button" onClick={onDelete}><Trash2 size={14}/> Удалить</button>}<button type="button" className="secondary-button" onClick={onCancel}>Отмена</button><button className="primary-button"><Save size={15}/> Сохранить</button></div>
  </form>;
}
function NoteForm({ initial, stories, onSave, onCancel, onDelete }: { initial: Note|null; stories: Story[]; onSave: (v: Omit<Note,"id">)=>void; onCancel: ()=>void; onDelete?: () => void }) {
  const [title,setTitle]=useState(initial?.title??"");
  const [category,setCategory]=useState(initial?.category??"Идея");
  const [storyId,setStoryId]=useState(initial?.storyId??stories[0]?.id??"");
  const [text,setText]=useState(initial?.text??"");
  const [kind,setKind]=useState<"idea"|"note">(initial?.kind ?? (initial?.category === "Идея" ? "idea" : "note"));
  return <form onSubmit={e=>{e.preventDefault();if(title.trim())onSave({title:title.trim(),category,storyId,text,kind});}} className="form-body">
    <Field label="Название"><input autoFocus value={title} onChange={e=>setTitle(e.target.value)} placeholder="Краткое название" required/></Field>
    <Field label="Тип материала"><select value={kind} onChange={e=>setKind(e.target.value as "idea"|"note")}><option value="idea">Идея</option><option value="note">Заметка</option></select></Field>
    <Field label="Категория"><select value={category} onChange={e=>setCategory(e.target.value)}><option>Идея</option><option>Механика</option><option>Сцена</option><option>Диалог</option><option>Вопрос</option><option>Референс</option></select></Field>
    <Field label="История"><select value={storyId} onChange={e=>setStoryId(e.target.value)}><option value="">Общий материал</option>{stories.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></Field>
    <Field label="Содержание"><textarea value={text} onChange={e=>setText(e.target.value)} rows={6} placeholder="Запиши задумку, пока она не потерялась..."/></Field>
    <div className="form-actions">{onDelete && <button type="button" className="secondary-button danger-button" onClick={onDelete}><Trash2 size={14}/> В корзину</button>}<button type="button" className="secondary-button" onClick={onCancel}>Отмена</button><button className="primary-button"><Save size={15}/> Сохранить</button></div>
  </form>;
}