import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen, Users, GitBranch, Globe2, Lightbulb, Image, Settings, FlaskConical,
  Search, Plus, ChevronDown, Sparkles, PanelLeftClose, Menu,
  MoreHorizontal, Clock3, ArrowUpRight, X, Save, Trash2, Library,
  LayoutDashboard, FileText, Bot, Brain, PanelsTopLeft, Archive
} from "lucide-react";
import Assistant from "./Assistant";
import AIWorkbench from "./AIWorkbench";
import AssetsLibrary from "./AssetsLibrary";
import StudioWorkspace from "./StudioWorkspace";
import ImportExportStudio from "./ImportExportStudio";
import PreviewTestingStudio from "./PreviewTestingStudio";
import type { StudioData, Character, CharacterTemplate, CustomEntityField, EntityFieldTemplate, EntityTypeDefinition, KnowledgeEntity, Note, PlotChoice, PlotScene, PlotVariable, Relation, RelationshipMapLayout, Story, TimelineEvent, CalendarDefinition, Universe, MaterialRevision, TextComment, AuditEntry } from "./types";
import { exportBackup, exportRecoveryCopy, hasRecoveryCopy, loadData, loadDataAsync, parseBackup, saveDataAsync } from "./storage";
import { loadWorkspacePreferences, saveWorkspacePreferences } from "./workspaceState";
import WorkspaceSettings from "./WorkspaceSettings";
import { applyLayoutPreset, loadLayoutPreferences, saveLayoutPreferences, type LayoutPresetName } from "./layoutPreferences";

type Section = "overview" | "stories" | "book" | "bookCharacters" | "bookNotes" | "bookPlot" | "bookEditor" | "bookHistory" | "bookWorld" | "bookRelations" | "bookMap" | "bookTimeline" | "bookUniverses" | "characters" | "ideas" | "commonNotes" | "commonIdeas" | "trash" | "world" | "plot" | "studio" | "assets" | "publishing" | "previewTesting" | "assistant" | "aiWorkbench" | "settings";

const navItems: { id: Section; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "overview", label: "Обзор студии", icon: LayoutDashboard },
  { id: "stories", label: "Все книги", icon: BookOpen },
  { id: "commonIdeas", label: "Общие идеи", icon: Sparkles },
  { id: "commonNotes", label: "Общие заметки", icon: FileText },
  { id: "trash", label: "Корзина", icon: Trash2 },
];

const bookNavItems: { id: Section; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "book", label: "Обзор книги", icon: LayoutDashboard },
  { id: "bookCharacters", label: "Персонажи", icon: Users },
  { id: "bookNotes", label: "Заметки и идеи", icon: Lightbulb },
  { id: "bookPlot", label: "Сюжет и сцены", icon: GitBranch },
  { id: "bookEditor", label: "Редактор", icon: PanelsTopLeft },
  { id: "bookHistory", label: "История изменений", icon: Clock3 },
  { id: "bookWorld", label: "Энциклопедия мира", icon: Globe2 },
  { id: "bookRelations", label: "Связи", icon: GitBranch },
  { id: "bookMap", label: "Карта мира", icon: Globe2 },
  { id: "bookTimeline", label: "Хронология", icon: Clock3 },
  { id: "bookUniverses", label: "Канон и альтернативы", icon: GitBranch },
  { id: "assets", label: "Иллюстрации", icon: Image },
  { id: "publishing", label: "Импорт и публикация", icon: Archive },
  { id: "previewTesting", label: "Предпросмотр и бета", icon: FlaskConical },
  { id: "assistant", label: "Чаты с ИИ", icon: Bot },
  { id: "aiWorkbench", label: "Память и правила ИИ", icon: Brain },
  { id: "settings", label: "Настройки книги", icon: Settings },
];

const WORLD_ENTITY_TYPES = [
  { id: "location", label: "Локация" },
  { id: "organization", label: "Организация" },
  { id: "item", label: "Предмет" },
  { id: "people", label: "Народ" },
  { id: "event", label: "Событие" },
  { id: "ability", label: "Способность" },
] as const;

const sectionTitles: Record<Section, string> = {
  overview: "Рабочее пространство",
  stories: "Мои истории",
  book: "Мастерская книги",
  bookCharacters: "Персонажи",
  bookNotes: "Заметки и идеи",
  bookPlot: "Сюжет и сцены",
  bookEditor: "Редактор",
  bookHistory: "История изменений",
  bookWorld: "Энциклопедия мира",
  bookRelations: "Связи",
  bookMap: "Карта мира",
  bookTimeline: "Хронология",
  bookUniverses: "Канон и альтернативы",
  characters: "Персонажи",
  plot: "Сюжет и ветвления",
  studio: "Визуальная студия",
  world: "Энциклопедия мира",
  ideas: "Идеи и заметки",
  commonIdeas: "Общие идеи",
  commonNotes: "Общие заметки",
  trash: "Корзина",
  assets: "Иллюстрации",
  publishing: "Импорт и публикация",
  previewTesting: "Предпросмотр и тестирование",
  assistant: "ИИ-помощник",
  aiWorkbench: "Память и правила ИИ",
  settings: "Настройки",
};

function uid() {
  return Math.random().toString(36).slice(2, 10);
}

function normalizeSavedBookSection(section: Section): Section {
  const legacy: Partial<Record<Section, Section>> = {
    characters: "bookCharacters", ideas: "bookNotes", plot: "bookPlot", studio: "bookEditor", world: "bookWorld"
  };
  return legacy[section] ?? section;
}


export default function App() {
  const [data, setData] = useState(loadData);
  const [storageReady, setStorageReady] = useState(false);
  const [saveStatus, setSaveStatus] = useState<{ ok: boolean; bytes: number; savedAt?: string; error?: string }>({ ok: true, bytes: 0 });
  const [recoveryAvailable] = useState(hasRecoveryCopy);
  const makeRevision = (record: Record<string, unknown>, collection: MaterialRevision["collection"], storyId: string, title: string, reason = "Перед изменением"): MaterialRevision => ({ id: uid(), storyId, universeId: typeof record.universeId === "string" ? record.universeId : undefined, collection, recordId: String(record.id ?? ""), title, snapshot: JSON.parse(JSON.stringify(record)) as Record<string, unknown>, createdAt: new Date().toISOString(), reason });
  const [workspacePreferences] = useState(loadWorkspacePreferences);
  const [layoutConfig, setLayoutConfig] = useState(() => loadLayoutPreferences(workspacePreferences.selectedStoryId));
  const layoutScopeRef = useRef<string | null>(workspacePreferences.selectedStoryId);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [section, setSection] = useState<Section>(() => workspacePreferences.selectedStoryId
    ? normalizeSavedBookSection((workspacePreferences.bookSections[workspacePreferences.selectedStoryId] as Section) || "book")
    : (workspacePreferences.librarySection as Section) || "overview");
  const [selectedStoryId, setSelectedStoryId] = useState<string | null>(() => workspacePreferences.selectedStoryId);
  const [bookSections, setBookSections] = useState<Record<string, Section>>(() => workspacePreferences.bookSections as Record<string, Section>);
  const [librarySection, setLibrarySection] = useState<Section>(() => (workspacePreferences.librarySection as Section) || "overview");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState<"story" | "character" | "note" | "entity" | "relation" | "scene" | "choice" | "timelineEvent" | "calendar" | null>(null);
  const [editingStory, setEditingStory] = useState<Story | null>(null);
  const [editingCharacter, setEditingCharacter] = useState<Character | null>(null);
  const [editingNote, setEditingNote] = useState<Note | null>(null);
  const [editingEntity, setEditingEntity] = useState<KnowledgeEntity | null>(null);
  const [editingRelation, setEditingRelation] = useState<Relation | null>(null);
  const [editingScene, setEditingScene] = useState<PlotScene | null>(null);
  const [editingChoice, setEditingChoice] = useState<PlotChoice | null>(null);
  const [editingTimelineEvent, setEditingTimelineEvent] = useState<TimelineEvent | null>(null);
  const [editingCalendar, setEditingCalendar] = useState<CalendarDefinition | null>(null);

  useEffect(() => {
    let active = true;
    loadDataAsync().then(loaded => {
      if (!active) return;
      setData(loaded);
      setStorageReady(true);
    }).catch(error => {
      console.error("Story Studio: не удалось загрузить локальную базу.", error);
      if (active) setStorageReady(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!storageReady) return;
    let active = true;
    saveDataAsync(data).then(result => { if (active) setSaveStatus(result); });
    return () => { active = false; };
  }, [data, storageReady]);

  useEffect(() => {
    const applyRemoteWorkspace = (event: Event) => {
      const detail = (event as CustomEvent<{ workspace?: typeof data }>).detail;
      if (detail?.workspace) setData(detail.workspace);
    };
    window.addEventListener("story-studio-remote-workspace", applyRemoteWorkspace);
    return () => window.removeEventListener("story-studio-remote-workspace", applyRemoteWorkspace);
  }, []);

  useEffect(() => {
    saveWorkspacePreferences({ selectedStoryId, librarySection, bookSections });
  }, [selectedStoryId, librarySection, bookSections]);

  useEffect(() => {
    saveLayoutPreferences(selectedStoryId, layoutConfig);
  }, [selectedStoryId, layoutConfig]);

  useEffect(() => {
    const handleWorkspaceKeys = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = Boolean(target && (target.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(target.tagName)));
      const command = event.ctrlKey || event.metaKey;
      if (command && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (event.key === "Escape") {
        setQuery("");
        setMobileOpen(false);
        if (target instanceof HTMLElement) target.blur();
        return;
      }
      if (typing) return;
      if (command && event.shiftKey && event.key.toLowerCase() === "b") {
        event.preventDefault();
        setLayoutConfig(current => ({ ...current, sidebarCollapsed: !current.sidebarCollapsed, sidebarHidden: false }));
        return;
      }
      if (event.altKey && /^[1-5]$/.test(event.key)) {
        event.preventDefault();
        const presets: LayoutPresetName[] = ["Написание", "Персонажи", "Сюжет", "Редактирование", "Мир"];
        setLayoutConfig(current => applyLayoutPreset(presets[Number(event.key) - 1], current));
      }
    };
    window.addEventListener("keydown", handleWorkspaceKeys);
    return () => window.removeEventListener("keydown", handleWorkspaceKeys);
  }, []);

  useEffect(() => {
    if (!storageReady || !selectedStoryId || data.stories.some(story => story.id === selectedStoryId)) return;
    setSelectedStoryId(null);
    setSection(librarySection);
  }, [storageReady, selectedStoryId, data.stories, librarySection]);

  const activeStory = data.stories[0];
  const selectedStory = data.stories.find(story => story.id === selectedStoryId) ?? null;
  const selectedStoryUniverses = (data.universes ?? []).filter(item => item.storyId === selectedStory?.id);
  const canonUniverseId = selectedStoryUniverses.find(item => item.kind === "canon")?.id ?? "";
  const activeUniverseId = selectedStoryUniverses.some(item => item.id === selectedStory?.activeUniverseId) ? selectedStory!.activeUniverseId! : canonUniverseId;
  const activeUniverse = selectedStoryUniverses.find(item => item.id === activeUniverseId);
  const activeBaseUniverseId = activeUniverse?.kind === "alternate" ? (activeUniverse.parentUniverseId ?? activeUniverse.id) : canonUniverseId;
  const selectedStoryCharacters = selectedStory ? data.characters.filter(item => item.storyId === selectedStory.id && (
    item.universeId === activeUniverseId ||
    (!item.universeId && activeUniverseId === activeBaseUniverseId && activeBaseUniverseId === canonUniverseId) ||
    (activeUniverseId !== activeBaseUniverseId && (item.universeId === activeBaseUniverseId || (!item.universeId && activeBaseUniverseId === canonUniverseId)) &&
      !(data.characters ?? []).some(override => override.universeId === activeUniverseId && override.baseCharacterId === item.id))
  )).map(item => item.baseCharacterId ? { ...item, id: item.baseCharacterId, sourceRecordId: item.id } : item) : [];
  const selectedStoryEntities = selectedStory ? (data.entities ?? []).filter(item => item.storyId === selectedStory.id && (
    item.universeId === activeUniverseId ||
    (!item.universeId && activeUniverseId === activeBaseUniverseId && activeBaseUniverseId === canonUniverseId) ||
    (activeUniverseId !== activeBaseUniverseId && (item.universeId === activeBaseUniverseId || (!item.universeId && activeBaseUniverseId === canonUniverseId)) &&
      !(data.entities ?? []).some(override => override.universeId === activeUniverseId && override.baseEntityId === item.id))
  )).map(item => item.baseEntityId ? { ...item, id: item.baseEntityId, sourceRecordId: item.id } : item).filter(item => !item.archived) : [];
  const selectedStoryRelations = selectedStory ? (data.relations ?? []).filter(item => item.storyId === selectedStory.id && (
    item.universeId === activeUniverseId ||
    (!item.universeId && activeUniverseId === activeBaseUniverseId && activeBaseUniverseId === canonUniverseId) ||
    (activeUniverseId !== activeBaseUniverseId && (item.universeId === activeBaseUniverseId || (!item.universeId && activeBaseUniverseId === canonUniverseId)) &&
      !(data.relations ?? []).some(override => override.universeId === activeUniverseId && override.baseRelationId === item.id))
  )).map(item => item.baseRelationId ? { ...item, id: item.baseRelationId, sourceRecordId: item.id } : item) : [];
  const selectedStoryUniverseStats = selectedStoryUniverses.map(universe => {
    const countRecords = <T extends { id: string; storyId: string; universeId?: string }>(records: T[], baseId: (record: T) => string | undefined) => {
      const own = records.filter(item => item.storyId === selectedStory?.id && item.universeId === universe.id);
      const baseUniverseId = universe.kind === "alternate" ? (universe.parentUniverseId ?? universe.id) : canonUniverseId;
      const canon = records.filter(item => item.storyId === selectedStory?.id && (item.universeId === baseUniverseId || (!item.universeId && baseUniverseId === canonUniverseId)));
      const overrides = own.filter(item => Boolean(baseId(item)));
      const localOnly = own.filter(item => !baseId(item));
      const broken = overrides.filter(item => !canon.some(base => base.id === baseId(item)));
      const inherited = universe.id === baseUniverseId ? 0 : canon.filter(base => !overrides.some(item => baseId(item) === base.id)).length;
      return { total: universe.id === canonUniverseId ? canon.length : inherited + own.length, inherited, overrides: overrides.length, localOnly: localOnly.length, broken: broken.length };
    };
    const characters = countRecords(data.characters, item => item.baseCharacterId);
    const entities = countRecords(data.entities ?? [], item => item.baseEntityId);
    const relations = countRecords(data.relations ?? [], item => item.baseRelationId);
    const scenes = countRecords(data.scenes ?? [], item => item.baseSceneId);
    const events = countRecords(data.timelineEvents ?? [], item => item.baseEventId);
    return { universeId: universe.id, characters, entities, relations, scenes, events,
      total: characters.total + entities.total + relations.total + scenes.total + events.total,
      broken: characters.broken + entities.broken + relations.broken + scenes.broken + events.broken };
  });

  const selectedStoryUniverseDiffs: Array<{ universeId: string; overrideId: string; baseRecordId: string; category: string; title: string; fields: Array<{ name: string; before: string; after: string }> }> = [];
  const addUniverseDiffs = (category: string, records: Array<Record<string, unknown>>, baseKey: string, titleKey: string) => {
    selectedStoryUniverses.filter(universe => universe.kind === "alternate").forEach(universe => {
      records.filter(record => record.storyId === selectedStory?.id && record.universeId === universe.id && typeof record[baseKey] === "string").forEach(override => {
        const base = records.find(record => record.id === override[baseKey]);
        if (!base) return;
        const ignored = new Set(["id", "storyId", "universeId", "sourceRecordId", "createdAt", "updatedAt", "baseCharacterId", "baseEntityId", "baseRelationId", "baseSceneId", "baseEventId", "originRecordId"]);
        const keys = Array.from(new Set([...Object.keys(base), ...Object.keys(override)])).filter(key => !ignored.has(key));
        const fields = keys.flatMap(name => {
          const beforeValue = JSON.stringify(base[name]);
          const afterValue = JSON.stringify(override[name]);
          if (beforeValue === afterValue) return [];
          const format = (value: unknown) => {
            const result = value === undefined ? "—" : typeof value === "string" ? value : JSON.stringify(value);
            return (result ?? "—").length > 180 ? (result ?? "—").slice(0, 177) + "…" : result ?? "—";
          };
          return [{ name, before: format(base[name]), after: format(override[name]) }];
        });
        if (fields.length) selectedStoryUniverseDiffs.push({ universeId: universe.id, overrideId: String(override.id), baseRecordId: String(base.originRecordId ?? base.id), category, title: String(override[titleKey] ?? base[titleKey] ?? "Без названия"), fields });
      });
    });
  };
  addUniverseDiffs("Персонаж", data.characters as unknown as Array<Record<string, unknown>>, "baseCharacterId", "name");
  addUniverseDiffs("Энциклопедия", (data.entities ?? []) as unknown as Array<Record<string, unknown>>, "baseEntityId", "title");
  addUniverseDiffs("Связь", (data.relations ?? []) as unknown as Array<Record<string, unknown>>, "baseRelationId", "type");
  addUniverseDiffs("Сцена", (data.scenes ?? []) as unknown as Array<Record<string, unknown>>, "baseSceneId", "title");
  addUniverseDiffs("Событие хронологии", (data.timelineEvents ?? []) as unknown as Array<Record<string, unknown>>, "baseEventId", "title");

  function syncUniverseFields(universeId: string, category: string, overrideId: string, fieldNames: string[]) {
    if (!fieldNames.length) return;
    const collectionByCategory: Record<string, "characters" | "entities" | "relations" | "scenes" | "timelineEvents"> = {
      "Персонаж": "characters", "Энциклопедия": "entities", "Связь": "relations", "Сцена": "scenes", "Событие хронологии": "timelineEvents"
    };
    const baseKeyByCategory: Record<string, string> = {
      "Персонаж": "baseCharacterId", "Энциклопедия": "baseEntityId", "Связь": "baseRelationId", "Сцена": "baseSceneId", "Событие хронологии": "baseEventId"
    };
    const collection = collectionByCategory[category];
    const baseKey = baseKeyByCategory[category];
    if (!collection || !baseKey) return;
    setData(prev => {
      const records = (prev[collection] ?? []) as Array<{ id: string }>;
      const rawRecords = records as Array<Record<string, unknown>>;
      const override = rawRecords.find(record => record.id === overrideId && record.universeId === universeId);
      if (!override) return prev;
      const base = rawRecords.find(record => record.id === override[baseKey]);
      if (!base) return prev;
      const protectedKeys = new Set(["id", "storyId", "universeId", "sourceRecordId", "baseCharacterId", "baseEntityId", "baseRelationId", "baseSceneId", "baseEventId", "originRecordId", "createdAt"]);
      const safeFields = fieldNames.filter(field => !protectedKeys.has(field) && Object.prototype.hasOwnProperty.call(base, field));
      if (!safeFields.length) return prev;
      const revision = makeRevision(override, collection, String(override.storyId ?? selectedStory?.id ?? ""), String(override.name ?? override.title ?? override.type ?? "Материал"), "Перед синхронизацией из канона");
      const updated = rawRecords.map(record => {
        if (record.id !== overrideId) return record;
        const next = { ...record };
        safeFields.forEach(field => { next[field] = base[field]; });
        if ("updatedAt" in next) next.updatedAt = new Date().toISOString();
        return next;
      }) as unknown as typeof records;
      const audit = { id: uid(), storyId: selectedStory?.id, actor: "author" as const, action: "universe.selective-sync", targetType: category, targetId: overrideId, summary: `Синхронизированы поля из канона: ${safeFields.join(", ")}`, createdAt: new Date().toISOString() };
      return { ...prev, [collection]: updated, revisions: [...(prev.revisions ?? []), revision], auditLog: [...(prev.auditLog ?? []), audit] };
    });
  }


  function promoteUniverseFields(universeId: string, category: string, overrideId: string, fieldNames: string[]) {
    if (!fieldNames.length || !selectedStory) return;
    const collections: Record<string, MaterialRevision["collection"]> = { "Персонаж": "characters", "Энциклопедия": "entities", "Связь": "relations", "Сцена": "scenes", "Событие хронологии": "timelineEvents" };
    const baseKeys: Record<string, string> = { "Персонаж": "baseCharacterId", "Энциклопедия": "baseEntityId", "Связь": "baseRelationId", "Сцена": "baseSceneId", "Событие хронологии": "baseEventId" };
    const collection = collections[category], baseKey = baseKeys[category];
    if (!collection || !baseKey) return;
    setData(prev => {
      const records = (prev[collection] ?? []) as unknown as Array<Record<string, unknown>>;
      const override = records.find(record => record.id === overrideId && record.universeId === universeId);
      if (!override) return prev;
      const base = records.find(record => record.id === override[baseKey]);
      if (!base) return prev;
      const protectedKeys = new Set(["id","storyId","universeId","sourceRecordId","baseCharacterId","baseEntityId","baseRelationId","baseSceneId","baseEventId","originRecordId","createdAt"]);
      const fields = fieldNames.filter(field => !protectedKeys.has(field) && Object.prototype.hasOwnProperty.call(override, field));
      if (!fields.length) return prev;
      const revision = makeRevision(base, collection, selectedStory.id, String(base.name ?? base.title ?? base.type ?? "Материал"), "Контрольная точка перед переносом из альтернативы");
      const updated = records.map(record => {
        if (record.id !== base.id) return record;
        const next = { ...record }; fields.forEach(field => { next[field] = override[field]; });
        if ("updatedAt" in next) next.updatedAt = new Date().toISOString();
        return next;
      });
      const now = new Date().toISOString();
      const sourceUniverse = (prev.universes ?? []).find(item => item.id === universeId);
      const canonId = sourceUniverse?.parentUniverseId ?? (sourceUniverse?.kind === "canon" ? sourceUniverse.id : (prev.universes ?? []).find(item => item.storyId === selectedStory.id && item.kind === "canon")?.id);
      const audit = { id: uid(), storyId: selectedStory.id, actor: "author" as const, action: "universe.promote-fields", targetType: category, targetId: String(base.id), summary: `В канон перенесены поля из альтернативы: ${fields.join(", ")}`, createdAt: now };
      return { ...prev, [collection]: updated as never, universes: (prev.universes ?? []).map(item => item.id === canonId ? { ...item, version: item.version + 1, updatedAt: now } : item), revisions: [...(prev.revisions ?? []), revision], auditLog: [...(prev.auditLog ?? []), audit] };
    });
  }

  function createMergedCanon(name: string, description: string, sourceUniverseIds: string[]) {
    if (!selectedStory || !name.trim() || !sourceUniverseIds.length) return;
    const sourceNames = selectedStoryUniverses.filter(item => sourceUniverseIds.includes(item.id)).map(item => item.name);
    if (!window.confirm(`Создать новый канон «${name}» на основе текущего канона и альтернатив: ${sourceNames.join(", ")}? При конфликте значений для одного поля приоритет получит последняя выбранная альтернатива. Старый канон и исходные альтернативы сохранятся.`)) return;
    setData(prev => {
      const oldCanon = (prev.universes ?? []).find(item => item.storyId === selectedStory.id && item.kind === "canon");
      if (!oldCanon) return prev;
      const now = new Date().toISOString(), newId = uid();
      const build = (input: Array<Record<string, any>>, baseKey: string) => {
        const baseRecords = input.filter(record => record.storyId === selectedStory.id && (record.universeId === oldCanon.id || !record.universeId));
        const idMap: Record<string, string> = {};
        const output: Array<Record<string, any>> = baseRecords.map(record => {
          const id = uid(); idMap[String(record.id)] = id;
          if (typeof record.originRecordId === "string") idMap[record.originRecordId] = id;
          const clone: Record<string, any> = { ...record, id, universeId: newId, originRecordId: record.originRecordId ?? String(record.id), updatedAt: now }; delete clone[baseKey]; delete clone.sourceRecordId; return clone;
        });
        sourceUniverseIds.forEach(sourceId => input.filter(record => record.storyId === selectedStory.id && record.universeId === sourceId).forEach(source => {
          const baseId = source[baseKey] as string | undefined;
          if (baseId && idMap[baseId]) {
            const target = output.find(record => record.id === idMap[baseId]);
            if (target) {
              const fixed = { id: target.id, storyId: target.storyId, universeId: newId, createdAt: target.createdAt };
              Object.keys(source).forEach(key => { if (!["id","storyId","universeId","sourceRecordId","originRecordId","createdAt",baseKey].includes(key)) target[key] = source[key]; });
              Object.assign(target, fixed, { updatedAt: now }); idMap[String(source.id)] = target.id;
            }
          } else if (!baseId) {
            const id = uid(); idMap[String(source.id)] = id;
            if (typeof source.originRecordId === "string") idMap[source.originRecordId] = id;
            const clone: Record<string, any> = { ...source, id, universeId: newId, originRecordId: source.originRecordId ?? String(source.id), updatedAt: now }; delete clone[baseKey]; delete clone.sourceRecordId; output.push(clone);
          }
        }));
        return { records: output, idMap };
      };
      const chars = build(prev.characters as unknown as Array<Record<string, any>>, "baseCharacterId");
      const entities = build((prev.entities ?? []) as Array<Record<string, any>>, "baseEntityId");
      const relations = build((prev.relations ?? []) as Array<Record<string, any>>, "baseRelationId");
      const scenes = build((prev.scenes ?? []) as Array<Record<string, any>>, "baseSceneId");
      const events = build((prev.timelineEvents ?? []) as Array<Record<string, any>>, "baseEventId");
      const endpointIds = { ...chars.idMap, ...entities.idMap };
      const remapNestedRefs = (value: any): any => {
        if (typeof value === "string") return endpointIds[value] ?? value;
        if (Array.isArray(value)) return value.map(remapNestedRefs);
        if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, nested]) => [key, remapNestedRefs(nested)]));
        return value;
      };
      const nextEntities = entities.records.map(record => ({ ...record, fields: remapNestedRefs(record.fields), customFields: remapNestedRefs(record.customFields) }));
      const nextRelations = relations.records.map(record => ({ ...record, metadata: remapNestedRefs(record.metadata), fromEntityId: endpointIds[String(record.fromEntityId)] ?? record.fromEntityId, toEntityId: endpointIds[String(record.toEntityId)] ?? record.toEntityId }));
      const nextEvents = events.records.map(record => ({ ...record, participantEntityIds: Array.isArray(record.participantEntityIds) ? record.participantEntityIds.map((id: string) => endpointIds[id] ?? id) : [], locationEntityId: typeof record.locationEntityId === "string" ? endpointIds[record.locationEntityId] ?? record.locationEntityId : record.locationEntityId }));
      const sceneIds = scenes.idMap;
      const choices = (prev.choices ?? []).filter(choice => sceneIds[choice.sceneId]).map(choice => ({ ...choice, id: uid(), sceneId: sceneIds[choice.sceneId], targetSceneId: choice.targetSceneId ? sceneIds[choice.targetSceneId] ?? undefined : undefined }));
      const universe: Universe = { id: newId, storyId: selectedStory.id, name: name.trim(), kind: "canon", description: description.trim(), createdAt: now, updatedAt: now, version: 1 };
      const audit = { id: uid(), storyId: selectedStory.id, actor: "author" as const, action: "universe.create-merged-canon", targetType: "universe", targetId: newId, summary: `Создан новый канон из источников: ${sourceNames.join(", ")}. Старый канон сохранён как отдельная версия.`, createdAt: now };
      const checkpoint: MaterialRevision = { id: uid(), storyId: selectedStory.id, universeId: oldCanon.id, collection: "scenes", recordId: oldCanon.id, title: oldCanon.name, snapshot: { universe: oldCanon, sourceUniverseIds, createdAt: now }, createdAt: now, reason: "Контрольная точка перед созданием нового канона", checkpoint: true };
      const attachLegacy = <T extends { storyId: string; universeId?: string }>(records: T[]) => records.map(record => record.storyId === selectedStory.id && !record.universeId ? { ...record, universeId: oldCanon.id } : record);
      return { ...prev, universes: [...(prev.universes ?? []).map(item => item.id === oldCanon.id ? { ...item, kind: "alternate" as const, name: item.name + " · прежний канон", version: item.version + 1, updatedAt: now } : item), universe], stories: prev.stories.map(item => item.id === selectedStory.id ? { ...item, activeUniverseId: newId, updatedAt: "Только что" } : item), characters: [...attachLegacy(prev.characters), ...(chars.records as unknown as typeof prev.characters)], entities: [...attachLegacy(prev.entities ?? []), ...(nextEntities as unknown as NonNullable<typeof prev.entities>)], relations: [...attachLegacy(prev.relations ?? []), ...(nextRelations as unknown as NonNullable<typeof prev.relations>)], scenes: [...attachLegacy(prev.scenes ?? []), ...(scenes.records as unknown as NonNullable<typeof prev.scenes>)], timelineEvents: [...attachLegacy(prev.timelineEvents ?? []), ...(nextEvents as unknown as NonNullable<typeof prev.timelineEvents>)], choices: [...(prev.choices ?? []), ...choices], revisions: [...(prev.revisions ?? []), checkpoint], auditLog: [...(prev.auditLog ?? []), audit] };
    });
  }

  function restoreRevision(revision: MaterialRevision) {
    if (revision.checkpoint) { window.alert("Это контрольная точка вселенной. Её можно просмотреть в истории, но восстановление целой вселенной пока не поддерживается."); return; }
    if (!window.confirm(`Восстановить «${revision.title}» из версии от ${new Date(revision.createdAt).toLocaleString("ru-RU")}? Текущая версия останется в истории.`)) return;
    setData(prev => {
      const records = (prev[revision.collection] ?? []) as unknown as Array<Record<string, unknown>>;
      const current = records.find(record => record.id === revision.recordId);
      const backup = current ? makeRevision(current, revision.collection, revision.storyId, revision.title, "Перед восстановлением версии") : undefined;
      const restoredRecord = { ...revision.snapshot, id: revision.recordId, storyId: revision.storyId };
      const restored = current ? records.map(record => record.id === revision.recordId ? restoredRecord : record) : [restoredRecord, ...records];
      const audit = { id: uid(), storyId: revision.storyId, actor: "author" as const, action: "history.restore", targetType: revision.collection, targetId: revision.recordId, summary: `Восстановлена версия материала «${revision.title}»`, createdAt: new Date().toISOString() };
      return { ...prev, [revision.collection]: restored as never, revisions: [...(prev.revisions ?? []), ...(backup ? [backup] : [])], auditLog: [...(prev.auditLog ?? []), audit] };
    });
  }
  function updateSceneDraft(scene: PlotScene) {
    setData(prev => {
      const scenes = prev.scenes ?? [], current = scenes.find(item => item.id === scene.id);
      if (!current || (current.title === scene.title && current.body === scene.body && current.format === scene.format)) return prev;
      const revision = makeRevision(current as unknown as Record<string, unknown>, "scenes", scene.storyId, scene.title, "Автосохранение перед следующим изменением");
      return { ...prev, scenes: scenes.map(item => item.id === scene.id ? { ...scene, updatedAt: new Date().toISOString() } : item), revisions: [...(prev.revisions ?? []), revision] };
    });
  }
  function addTextComment(comment: Omit<TextComment, "id" | "createdAt">) {
    setData(prev => ({ ...prev, comments: [...(prev.comments ?? []), { ...comment, id: uid(), createdAt: new Date().toISOString() }] }));
  }
  function setTextCommentStatus(id: string, status: TextComment["status"]) {
    setData(prev => ({ ...prev, comments: (prev.comments ?? []).map(item => item.id === id ? { ...item, status } : item) }));
  }

  const filteredStories = useMemo(
    () => data.stories.filter(s => `${s.title} ${s.genre} ${s.description}`.toLowerCase().includes(query.toLowerCase())),
    [data.stories, query]
  );

  const globalSearchResults = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("ru");
    if (!needle) return [];
    const matches: Array<{ id: string; title: string; detail: string; storyId: string | null; section: Section }> = [];
    const add = (id: string, title: string, detail: string, storyId: string | null, target: Section) => {
      if (title.toLocaleLowerCase("ru").includes(needle) || detail.toLocaleLowerCase("ru").includes(needle)) {
        matches.push({ id, title, detail, storyId, section: target });
      }
    };
    data.stories.forEach(item => add(item.id, item.title, item.genre || "Книга", null, "stories"));
    data.characters.forEach(item => add(item.id, item.name, "Персонаж", item.storyId, "characters"));
    (data.entities ?? []).forEach(item => add(item.id, item.title, item.typeId || "Материал мира", item.storyId, "world"));
    data.notes.forEach(item => add(item.id, item.title, "Заметка", item.storyId || null, item.storyId ? "ideas" : "commonNotes"));
    (data.scenes ?? []).forEach(item => add(item.id, item.title, "Сцена", item.storyId, "studio"));
    (data.timelineEvents ?? []).forEach(item => add(item.id, item.title, "Событие хронологии", item.storyId, "book"));
    return matches.slice(0, 12);
  }, [data, query]);

  function openGlobalSearchResult(result: { storyId: string | null; section: Section }) {
    if (result.storyId) {
      const targetSection = normalizeSavedBookSection(result.section);
      setSelectedStoryId(result.storyId);
      setSection(targetSection);
      setBookSections(previous => ({ ...previous, [result.storyId!]: targetSection }));
      setLayoutConfig(loadLayoutPreferences(result.storyId));
    } else {
      setSelectedStoryId(null);
      setSection(result.section);
      setLibrarySection(result.section);
      setLayoutConfig(loadLayoutPreferences(null));
    }
    setQuery("");
    setMobileOpen(false);
  }

  function startSidebarResize(event: React.MouseEvent<HTMLDivElement>) {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = layoutConfig.sidebarWidth;
    const direction = layoutConfig.sidebarSide === "left" ? 1 : -1;
    const move = (moveEvent: MouseEvent) => {
      const next = Math.max(190, Math.min(480, startWidth + (moveEvent.clientX - startX) * direction));
      setLayoutConfig(current => ({ ...current, sidebarWidth: Math.round(next) }));
    };
    const stop = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", stop);
      document.body.classList.remove("resizing-sidebar");
    };
    document.body.classList.add("resizing-sidebar");
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", stop);
  }

  function openEntity(entity?: KnowledgeEntity) {
    setEditingEntity(entity ?? { id: "", storyId: selectedStoryId ?? data.stories[0]?.id ?? "", universeId: section === "book" ? (activeUniverseId || undefined) : undefined, typeId: "location", title: "", fields: { description: "" }, tags: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    setModal("entity");
  }

  function openScene(scene?: PlotScene) {
    const storyId = selectedStoryId ?? data.stories[0]?.id ?? "";
    setEditingScene(scene ?? { id: "", storyId, universeId: activeUniverseId || undefined, title: "", body: "", format: "prose", order: (data.scenes ?? []).filter(item => item.storyId === storyId && (item.universeId === activeUniverseId || (!item.universeId && activeUniverseId === canonUniverseId))).length, status: "draft", tags: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
    setModal("scene");
  }

  function openTimelineEvent(event?: TimelineEvent) {
    const storyId = selectedStoryId ?? data.stories[0]?.id ?? "";
    setEditingTimelineEvent(event ?? { id: "", storyId, universeId: activeUniverseId || undefined, title: "", description: "", datePrecision: "exact", dateValue: "", participantEntityIds: [] });
    setModal("timelineEvent");
  }

  function openCalendar(calendar?: CalendarDefinition) {
    const storyId = selectedStoryId ?? data.stories[0]?.id ?? "";
    setEditingCalendar(calendar ?? { id: "", storyId, name: "", monthNames: ["Январь", "Февраль", "Март", "Апрель", "Май", "Июнь", "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь"], monthLengths: [31,28,31,30,31,30,31,31,30,31,30,31], hasYearZero: false, epochDescription: "" });
    setModal("calendar");
  }

  function openChoice(sceneId: string, choice?: PlotChoice) {
    setEditingChoice(choice ?? { id: "", sceneId, label: "", targetSceneId: "", conditions: [], effects: [] });
    setModal("choice");
  }

  function openRelation(relation?: Relation) {
    setEditingRelation(relation ?? {
      id: "", storyId: selectedStoryId ?? data.stories[0]?.id ?? "", universeId: section === "book" ? (activeUniverseId || undefined) : undefined,
      fromEntityId: "", toEntityId: "", type: "Знакомы",
      direction: "directed", description: "", visibility: "author"
    });
    setModal("relation");
  }

  function openBook(story: Story) {
    setLayoutConfig(loadLayoutPreferences(story.id));
    setSelectedStoryId(story.id);
    setSection(normalizeSavedBookSection(bookSections[story.id] ?? "book"));
    setQuery("");
    setMobileOpen(false);
  }

  function returnToLibrary() {
    setLayoutConfig(loadLayoutPreferences(null));
    setSelectedStoryId(null);
    setSection(librarySection);
    setMobileOpen(false);
  }

  function navigateBookSection(next: Section) {
    if (!selectedStory) return;
    setBookSections(previous => ({ ...previous, [selectedStory.id]: next }));
    setSection(next);
    setMobileOpen(false);
  }

  function openBookAssistant() {
    if (!selectedStory) return;
    const id = `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setData(prev => ({
      ...prev,
      chats: [{
        id,
        title: `Обсуждение: ${selectedStory.title}`,
        storyId: selectedStory.id,
        updatedAt: new Date().toISOString(),
        messages: [{ role: "assistant", content: `Это диалог по книге «${selectedStory.title}». Я буду учитывать материалы именно этой истории.` }]
      }, ...prev.chats]
    }));
    navigateBookSection("assistant");
  }

  function openStory(story?: Story) {
    setEditingStory(story ?? null);
    setModal("story");
  }
  function openCharacter(character?: Character) {
    setEditingCharacter(character ?? { id: "", name: "", role: "", storyId: selectedStoryId ?? data.stories[0]?.id ?? "", traits: "", notes: "", appearance: "", biography: "", goals: "", fears: "", secrets: "", universeId: section === "book" ? (activeUniverseId || undefined) : undefined });
    setModal("character");
  }
  function openNote(note?: Note) {
    setEditingNote(note ?? { id: "", title: "", text: "", category: "Заметка", storyId: selectedStoryId ?? data.stories[0]?.id ?? "", kind: "note" });
    setModal("note");
  }
  function closeModal() {
    setModal(null);
    setEditingStory(null);
    setEditingCharacter(null);
    setEditingNote(null);
    setEditingEntity(null);
    setEditingRelation(null);
    setEditingScene(null);
    setEditingChoice(null);
    setEditingTimelineEvent(null);
    setEditingCalendar(null);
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
    setData(prev => {
      const sourceRecordId = editingCharacter?.sourceRecordId ?? editingCharacter?.id;
      const isNewOverride = Boolean(form.baseCharacterId && editingCharacter?.id === form.baseCharacterId && !editingCharacter?.sourceRecordId);
      if (isNewOverride) return { ...prev, characters: [{ ...form, id: uid() }, ...prev.characters] };
      if (editingCharacter?.baseCharacterId && sourceRecordId && !form.baseCharacterId) {
        return { ...prev, characters: prev.characters.map(character => character.id === editingCharacter.baseCharacterId ? { ...character, ...form, id: character.id } : character).filter(character => character.id !== sourceRecordId) };
      }
      if (sourceRecordId) {
        const current = prev.characters.find(character => character.id === sourceRecordId);
        const revision = current ? makeRevision(current as unknown as Record<string, unknown>, "characters", current.storyId, current.name) : undefined;
        return { ...prev, characters: prev.characters.map(character => character.id === sourceRecordId ? { ...character, ...form } : character), revisions: [...(prev.revisions ?? []), ...(revision ? [revision] : [])] };
      }
      return { ...prev, characters: [{ ...form, id: uid() }, ...prev.characters] };
    });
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

  function saveCharacterTemplate(template: Omit<CharacterTemplate, "id">) {
    setData(prev => ({ ...prev, characterTemplates: [...(prev.characterTemplates ?? []).filter(item => !(item.storyId === template.storyId && item.name.trim().toLocaleLowerCase() === template.name.trim().toLocaleLowerCase())), { ...template, id: uid() }] }));
  }

  function saveEntityFieldTemplate(template: Omit<EntityFieldTemplate, "id">) {
    setData(prev => ({ ...prev, entityFieldTemplates: [...(prev.entityFieldTemplates ?? []).filter(item => !(item.storyId === template.storyId && item.typeId === template.typeId && item.name.toLowerCase() === template.name.toLowerCase())), { ...template, id: uid() }] }));
  }

  function saveEntity(form: Omit<KnowledgeEntity, "id" | "createdAt" | "updatedAt">) {
    setData(prev => {
      const now = new Date().toISOString();
      const entities = prev.entities ?? [];
      const sourceRecordId = editingEntity?.sourceRecordId ?? editingEntity?.id;
      const isNewOverride = Boolean(form.baseEntityId && editingEntity?.id === form.baseEntityId && !editingEntity?.sourceRecordId);
      if (isNewOverride) return { ...prev, entities: [{ ...form, id: uid(), createdAt: now, updatedAt: now }, ...entities] };
      if (editingEntity?.baseEntityId && sourceRecordId && !form.baseEntityId) {
        return { ...prev, entities: entities.map(entity => entity.id === editingEntity.baseEntityId ? { ...entity, ...form, id: entity.id, updatedAt: now } : entity).filter(entity => entity.id !== sourceRecordId) };
      }
      if (sourceRecordId) {
        const current = entities.find(entity => entity.id === sourceRecordId);
        const revision = current ? makeRevision(current as unknown as Record<string, unknown>, "entities", current.storyId, current.title) : undefined;
        return { ...prev, entities: entities.map(entity => entity.id === sourceRecordId ? { ...entity, ...form, updatedAt: now } : entity), revisions: [...(prev.revisions ?? []), ...(revision ? [revision] : [])] };
      }
      return { ...prev, entities: [{ ...form, id: uid(), createdAt: now, updatedAt: now }, ...entities] };
    });
    closeModal();
  }

  function archiveEntity(id: string) {
    if (!confirm("Переместить материал в архив? Его можно будет восстановить позже.")) return;
    setData(prev => ({ ...prev, entities: (prev.entities ?? []).map(entity => entity.id === id ? { ...entity, archived: true, updatedAt: new Date().toISOString() } : entity) }));
    closeModal();
  }

  function saveScene(form: Omit<PlotScene, "id" | "createdAt" | "updatedAt">) {
    setData(prev => {
      const now = new Date().toISOString();
      const scenes = prev.scenes ?? [];
      const universeId = activeUniverseId || undefined;
      if (editingScene?.id && form.baseSceneId && editingScene.id === form.baseSceneId) return { ...prev, scenes: [...scenes, { ...form, id: uid(), createdAt: now, updatedAt: now }] }; 
      return { ...prev, scenes: editingScene?.id ? scenes.map(item => item.id === editingScene.id ? { ...item, ...form, universeId: form.universeId ?? universeId, updatedAt: now } : item) : [{ ...form, universeId: form.universeId ?? universeId, id: uid(), createdAt: now, updatedAt: now }, ...scenes] };
    });
    closeModal();
  }

  function saveTimelineEvent(form: Omit<TimelineEvent, "id">) {
    setData(prev => {
      const events = prev.timelineEvents ?? [];
      const universeId = selectedStory?.activeUniverseId ?? (prev.universes ?? []).find(item => item.storyId === (selectedStoryId ?? "") && item.kind === "canon")?.id;
      if (editingTimelineEvent?.id && form.baseEventId && editingTimelineEvent.id === form.baseEventId) return { ...prev, timelineEvents: [...events, { ...form, id: uid() }] };
      if (editingTimelineEvent?.id) {
        const current = events.find(item => item.id === editingTimelineEvent.id);
        const revision = current ? makeRevision(current as unknown as Record<string, unknown>, "timelineEvents", current.storyId, current.title) : undefined;
        return { ...prev, timelineEvents: events.map(item => item.id === editingTimelineEvent.id ? { ...item, ...form, universeId: form.universeId ?? universeId } : item), revisions: [...(prev.revisions ?? []), ...(revision ? [revision] : [])] };
      }
      return { ...prev, timelineEvents: [{ ...form, universeId: form.universeId ?? universeId, id: uid() }, ...events] };
    });
    closeModal();
  }

  function saveCalendar(form: Omit<CalendarDefinition, "id">) {
    setData(prev => { const calendars = prev.calendars ?? []; return { ...prev, calendars: editingCalendar?.id ? calendars.map(item => item.id === editingCalendar.id ? { ...item, ...form } : item) : [{ ...form, id: uid() }, ...calendars] }; });
    closeModal();
  }

  function deleteCalendar(id: string) {
    if (!confirm("Удалить календарь? События сохранятся, но потеряют привязку к нему.")) return;
    setData(prev => ({ ...prev, calendars: (prev.calendars ?? []).filter(item => item.id !== id), timelineEvents: (prev.timelineEvents ?? []).map(event => event.calendarId === id ? { ...event, calendarId: undefined } : event) }));
    closeModal();
  }

  function deleteTimelineEvent(id: string) {
    if (!confirm("Удалить это событие из хронологии?")) return;
    setData(prev => ({ ...prev, timelineEvents: (prev.timelineEvents ?? []).filter(item => item.id !== id) }));
    closeModal();
  }

  function saveChoice(form: Omit<PlotChoice, "id">) {
    setData(prev => {
      const choices = prev.choices ?? [];
      return { ...prev, choices: editingChoice?.id ? choices.map(item => item.id === editingChoice.id ? { ...item, ...form } : item) : [{ ...form, id: uid() }, ...choices] };
    });
    closeModal();
  }

  function deleteScene(id: string) {
    if (!confirm("Удалить сцену? Связанные с ней выборы тоже будут удалены.")) return;
    setData(prev => ({ ...prev, scenes: (prev.scenes ?? []).filter(item => item.id !== id), choices: (prev.choices ?? []).filter(item => item.sceneId !== id && item.targetSceneId !== id) }));
    closeModal();
  }

  function saveRelation(form: Omit<Relation, "id">) {
    setData(prev => {
      const relations = prev.relations ?? [];
      const sourceRecordId = editingRelation?.sourceRecordId ?? editingRelation?.id;
      const isNewOverride = Boolean(form.baseRelationId && editingRelation?.id === form.baseRelationId && !editingRelation?.sourceRecordId);
      if (isNewOverride) return { ...prev, relations: [{ ...form, id: uid() }, ...relations] };
      if (editingRelation?.baseRelationId && sourceRecordId && !form.baseRelationId) {
        return { ...prev, relations: relations.map(item => item.id === editingRelation.baseRelationId ? { ...item, ...form, id: item.id } : item).filter(item => item.id !== sourceRecordId) };
      }
      if (sourceRecordId) {
        const current = relations.find(item => item.id === sourceRecordId);
        const revision = current ? makeRevision(current as unknown as Record<string, unknown>, "relations", current.storyId, current.type) : undefined;
        return { ...prev, relations: relations.map(item => item.id === sourceRecordId ? { ...item, ...form } : item), revisions: [...(prev.revisions ?? []), ...(revision ? [revision] : [])] };
      }
      return { ...prev, relations: [{ ...form, id: uid() }, ...relations] };
    });
    closeModal();
  }

  function deleteRelation(id: string) {
    if (!confirm("Удалить эту связь?")) return;
    setData(prev => ({ ...prev, relations: (prev.relations ?? []).filter(item => item.id !== id) }));
    closeModal();
  }

  function clearBookData(id: string, removeBook = false) {
    const action = removeBook ? "безвозвратно удалить книгу вместе со всеми её материалами" : "полностью очистить книгу, сохранив саму книгу";
    const book = data.stories.find(item => item.id === id);
    if (!book || !confirm(`Точно ${action} «${book.title}»? Это действие нельзя отменить. Перед продолжением скачай резервную копию в разделе «Экспорт и backup».`)) return;
    setData(prev => {
      const sceneIds = new Set((prev.scenes ?? []).filter(item => item.storyId === id).map(item => item.id));
      const betaIds = new Set((prev.betaTests ?? []).filter(item => item.storyId === id).map(item => item.id));
      const universeIds = new Set((prev.universes ?? []).filter(item => item.storyId === id).map(item => item.id));
      const keepStory = <T extends { storyId?: string }>(items?: T[]) => (items ?? []).filter(item => item.storyId !== id);
      return {
        ...prev,
        stories: removeBook ? prev.stories.filter(item => item.id !== id) : prev.stories,
        characters: keepStory(prev.characters),
        notes: keepStory(prev.notes),
        tasks: keepStory(prev.tasks),
        chats: keepStory(prev.chats),
        entityTypes: keepStory(prev.entityTypes),
        entities: keepStory(prev.entities),
        entityFieldTemplates: keepStory(prev.entityFieldTemplates),
        relations: keepStory(prev.relations),
        universes: keepStory(prev.universes),
        universeOverrides: (prev.universeOverrides ?? []).filter(item => !universeIds.has(item.universeId)),
        scenes: keepStory(prev.scenes),
        choices: (prev.choices ?? []).filter(item => !sceneIds.has(item.sceneId)),
        plotVariables: keepStory(prev.plotVariables),
        calendars: keepStory(prev.calendars),
        timelineEvents: keepStory(prev.timelineEvents),
        knowledgeClaims: keepStory(prev.knowledgeClaims),
        memories: keepStory(prev.memories),
        assets: keepStory(prev.assets),
        aiActionHistory: keepStory(prev.aiActionHistory),
        aiSettings: prev.aiSettings ? { ...prev.aiSettings, storyOverrides: Object.fromEntries(Object.entries(prev.aiSettings.storyOverrides ?? {}).filter(([storyKey]) => storyKey !== id)) } : prev.aiSettings,
        comments: keepStory(prev.comments),
        publications: keepStory(prev.publications),
        betaTests: keepStory(prev.betaTests),
        betaParticipants: (prev.betaParticipants ?? []).filter(item => !betaIds.has(item.betaTestId)),
        betaFeedback: (prev.betaFeedback ?? []).filter(item => !betaIds.has(item.betaTestId)),
        layouts: keepStory(prev.layouts),
        mapLayouts: keepStory(prev.mapLayouts),
        automationRules: keepStory(prev.automationRules),
        aiWorkflows: prev.aiWorkflows,
        aiWorkflowRuns: keepStory(prev.aiWorkflowRuns),
        auditLog: keepStory(prev.auditLog),
        revisions: keepStory(prev.revisions),
        trash: removeBook ? prev.trash.filter(item => !(item.type === "story" && item.payload.id === id)) : prev.trash,
      };
    });
    if (removeBook) {
      setSelectedStoryId(current => current === id ? null : current);
      setSection("stories");
      setLibrarySection("stories");
    }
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
    setData(prev => { const item = prev.characters.find(x => x.id === id); if (!item) return prev; return { ...prev, trash: [{ id: uid(), type: "character", title: item.name, deletedAt: new Date().toISOString(), payload: item }, ...prev.trash], characters: prev.characters.filter(x => x.id !== id).map(character => character.baseCharacterId === id ? { ...character, baseCharacterId: undefined } : character) }; });
    closeModal();
  }
  function deleteNote(id: string) {
    if (!confirm("Переместить заметку в корзину?")) return;
    setData(prev => { const item = prev.notes.find(x => x.id === id); if (!item) return prev; return { ...prev, trash: [{ id: uid(), type: "note", title: item.title, deletedAt: new Date().toISOString(), payload: item }, ...prev.trash], notes: prev.notes.filter(x => x.id !== id) }; });
    closeModal();
  }

  return (
    <div className={["app-shell",`layout-theme-${layoutConfig.theme}`,`layout-side-${layoutConfig.sidebarSide}`,layoutConfig.sidebarCollapsed?"layout-sidebar-collapsed":"",layoutConfig.sidebarHidden?"layout-sidebar-hidden":"",layoutConfig.density==="compact"?"layout-density-compact":"",`layout-font-${layoutConfig.fontFamily}`].filter(Boolean).join(" ")} style={{"--sidebar-width":(layoutConfig.sidebarCollapsed?76:layoutConfig.sidebarWidth)+"px","--accent":layoutConfig.accent,"--font-scale":layoutConfig.fontScale} as React.CSSProperties}>
      {mobileOpen && <button className="mobile-scrim" aria-label="Закрыть меню" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar ${mobileOpen ? "sidebar-open" : ""} ${selectedStory ? "sidebar-book-mode" : "sidebar-library-mode"}`}>
        <div className="brand">
          <div className="brand-mark"><Library size={19} /></div>
          <div className="brand-copy"><strong>Story Studio</strong><span>{selectedStory ? "Мастерская книги" : "Творческая мастерская"}</span></div>
          <button className="icon-button desktop-nav-toggle" onClick={() => { if (mobileOpen) setMobileOpen(false); else setLayoutConfig(current => ({ ...current, sidebarCollapsed: !current.sidebarCollapsed, sidebarHidden: false })); }} aria-label={mobileOpen ? "Закрыть навигацию" : layoutConfig.sidebarCollapsed ? "Развернуть навигацию" : "Свернуть навигацию"} title={mobileOpen ? "Закрыть навигацию" : layoutConfig.sidebarCollapsed ? "Развернуть навигацию" : "Свернуть навигацию"}><PanelLeftClose size={17}/></button>
        </div>

        {selectedStory ? <>
          <button className="library-return" onClick={returnToLibrary}><ArrowUpRight size={15}/> Вернуться в библиотеку</button>
          <button className="workspace-switch book-current-switch" onClick={returnToLibrary}>
            <span className="workspace-avatar"><BookOpen size={16}/></span>
            <span className="workspace-copy"><b>{selectedStory.title}</b><small>{selectedStory.genre || "Книга"}</small></span>
            <ChevronDown size={15}/>
          </button>
          <div className="nav-caption">МАСТЕРСКАЯ КНИГИ</div>
          <nav className="main-nav">
            {bookNavItems.map(item => {
              const Icon = item.icon;
              return <button key={item.id} className={`nav-item ${section === item.id ? "active" : ""}`} onClick={() => navigateBookSection(item.id)}>
                <Icon size={17}/><span>{item.label}</span>
                {item.id === "bookCharacters" && <em>{data.characters.filter(character => character.storyId === selectedStory.id).length}</em>}
              </button>;
            })}
          </nav>
          <div className="sidebar-book-switcher">
            <div className="nav-caption">ДРУГИЕ КНИГИ</div>
            {data.stories.filter(story => story.id !== selectedStory.id).map(story => <button key={story.id} className="book-switch-item" onClick={() => openBook(story)}><BookOpen size={14}/><span>{story.title}</span></button>)}
            {data.stories.length <= 1 && <small className="sidebar-empty-hint">Другие книги появятся здесь.</small>}
          </div>
        </> : <>
          <div className="nav-caption">МОИ КНИГИ</div>
          <nav className="main-nav sidebar-books-list">
            {data.stories.map(story => <button key={story.id} className="nav-item book-list-item" onClick={() => openBook(story)}>
              <BookOpen size={17}/><span>{story.title}</span><ArrowUpRight size={13}/>
            </button>)}
            <button className="nav-item sidebar-new-book" onClick={() => openStory()}><Plus size={17}/><span>Новая книга</span></button>
          </nav>
          <div className="nav-caption sidebar-section-caption">СТУДИЯ</div>
          <nav className="main-nav">
            {navItems.map(item => {
              const Icon = item.icon;
              return <button key={item.id} className={`nav-item ${section === item.id ? "active" : ""}`} onClick={() => { setLibrarySection(item.id); setSection(item.id); setMobileOpen(false); }}>
                <Icon size={17}/><span>{item.label}</span>
              </button>;
            })}
          </nav>
        </>}
        <div className="sidebar-bottom">
          {!selectedStory && <div className="storage-card">
            <div className="storage-icon"><Sparkles size={16}/></div>
            <div><b>Твоя мастерская</b><p>Идеи превращаются в истории.</p></div>
          </div>}
          {!selectedStory && <button className={`nav-item ${section === "settings" ? "active" : ""}`} onClick={() => { setLibrarySection("settings"); setSection("settings"); setMobileOpen(false); }}><Settings size={17}/><span>Настройки студии</span></button>}
          <div className="profile-row"><div className="profile-avatar">А</div><div><b>Автор</b><small>Личный аккаунт</small></div><MoreHorizontal size={18}/></div>
        </div>
        {!layoutConfig.sidebarHidden && !layoutConfig.sidebarCollapsed && <div className="sidebar-resize-handle" role="separator" aria-orientation="vertical" aria-label="Изменить ширину навигации" onMouseDown={startSidebarResize} />}
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu-button" onClick={() => setMobileOpen(true)} aria-label="Открыть меню"><Menu size={19}/></button>
            <button className="breadcrumb breadcrumb-button" onClick={selectedStory ? returnToLibrary : () => { setLibrarySection("overview"); setSection("overview"); }}>{selectedStory ? selectedStory.title : "Моя студия"}</button><span className="crumb-sep">/</span><b>{sectionTitles[section]}</b>
          </div>
          <div className="topbar-right">
            <div className={`save-indicator ${saveStatus.ok ? "saved" : "save-error"}`} title={saveStatus.ok ? `Локально сохранено · ${(saveStatus.bytes / 1024).toFixed(0)} КБ` : saveStatus.error}>
              <span className="save-indicator-dot"/><span>{saveStatus.ok ? "Сохранено" : "Не сохранено"}</span>
              {!saveStatus.ok && <button onClick={() => exportBackup(data)}>Скачать backup</button>}
              {recoveryAvailable && <button onClick={exportRecoveryCopy}>Повреждённые данные</button>}
            </div>
            <label className="search-box" onClick={()=>searchInputRef.current?.focus()}><Search size={16}/><input ref={searchInputRef} value={query} onChange={e => setQuery(e.target.value)} placeholder="Поиск по всей мастерской..."/><kbd>⌘ K</kbd></label>
            {query.trim() && <div className="global-search-results">
              <div className="global-search-heading">Результаты поиска <span>{globalSearchResults.length}</span><button onClick={() => setQuery("")}>Очистить</button></div>
              {globalSearchResults.length ? globalSearchResults.map(result => <button key={result.section + result.id} onClick={() => openGlobalSearchResult(result)}><span><b>{result.title}</b><small>{result.detail}</small></span><em>{result.storyId ? "Открыть книгу" : "Открыть"}</em></button>) : <p>Ничего не найдено. Попробуй другое название.</p>}
            </div>}
            <div className="top-avatar">А</div>
          </div>
        </header>

        <div className="content">
          {section === "overview" && <Overview data={data} onNavigate={setSection} onNewStory={() => openStory()} onNewCharacter={() => openCharacter()} onNewNote={() => openNote()} onOpenStory={openBook}/>}
          {section === "stories" && <Stories stories={filteredStories} onNew={() => openStory()} onEdit={openBook}/>}
          {(section === "book" || section.startsWith("book")) && selectedStory && <BookWorkspace initialTab={section === "book" ? "overview" : ({bookCharacters:"characters",bookNotes:"notes",bookPlot:"plot",bookEditor:"editor",bookHistory:"history",bookWorld:"world",bookRelations:"relations",bookMap:"map",bookTimeline:"timeline",bookUniverses:"universes"} as Record<string,string>)[section] as "overview" | "characters" | "notes" | "plot" | "editor" | "history" | "world" | "relations" | "map" | "timeline" | "universes"} onTabChange={tab => setSection(tab === "overview" ? "book" : ({characters:"bookCharacters",notes:"bookNotes",plot:"bookPlot",editor:"bookEditor",history:"bookHistory",world:"bookWorld",relations:"bookRelations",map:"bookMap",timeline:"bookTimeline",universes:"bookUniverses"} as Record<string,Section>)[tab])} story={selectedStory} activeUniverseId={activeUniverseId} universeStats={selectedStoryUniverseStats} universeDiffs={selectedStoryUniverseDiffs} onSyncUniverseFields={syncUniverseFields} onPromoteUniverseFields={promoteUniverseFields} onCreateMergedCanon={createMergedCanon} revisions={(data.revisions ?? []).filter(item => item.storyId === selectedStory.id)} onRestoreRevision={restoreRevision} onUpdateScene={updateSceneDraft} comments={(data.comments ?? []).filter(item => item.storyId === selectedStory.id)} onAddComment={addTextComment} onSetCommentStatus={setTextCommentStatus} auditLog={(data.auditLog ?? []).filter(item => item.storyId === selectedStory.id)} onSelectUniverse={universeId => setData(prev => ({ ...prev, stories: prev.stories.map(item => item.id === selectedStory.id ? { ...item, activeUniverseId: universeId } : item) }))} universes={selectedStoryUniverses} onCreateUniverse={(kind, name, description) => setData(prev => { const existing = (prev.universes ?? []).filter(item => item.storyId === selectedStory.id); if (kind === "canon" && existing.some(item => item.kind === "canon")) return prev; const now = new Date().toISOString(); const canon = existing.find(item => item.kind === "canon"); const universe: Universe = { id: uid(), storyId: selectedStory.id, name, kind, parentUniverseId: kind === "alternate" ? canon?.id : undefined, description, createdAt: now, updatedAt: now, version: 1 }; return { ...prev, universes: [...(prev.universes ?? []), universe], stories: kind === "canon" && !selectedStoryUniverses.some(item => item.id === selectedStory.activeUniverseId) ? prev.stories.map(item => item.id === selectedStory.id ? { ...item, activeUniverseId: universe.id } : item) : prev.stories }; })} characters={selectedStoryCharacters} onUpdateCharacterLayout={(character, layout) => setData(prev => ({ ...prev, characters: prev.characters.map(item => item.id === (character.sourceRecordId ?? character.id) ? { ...item, cardLayout: layout } : item) }))} notes={data.notes.filter(item => item.storyId === selectedStory.id)} timelineEvents={(data.timelineEvents ?? []).filter(item => item.storyId === selectedStory.id && (item.universeId === activeUniverseId || (!item.universeId && activeUniverseId === activeBaseUniverseId && activeBaseUniverseId === canonUniverseId) || (activeUniverseId !== activeBaseUniverseId && (item.universeId === activeBaseUniverseId || (!item.universeId && activeBaseUniverseId === canonUniverseId)) && !(data.timelineEvents ?? []).some(override => override.universeId === activeUniverseId && override.baseEventId === item.id))))} calendars={(data.calendars ?? []).filter(item => item.storyId === selectedStory.id)} onNewCalendar={() => openCalendar()} onEditCalendar={openCalendar} onNewTimelineEvent={() => openTimelineEvent()} onEditTimelineEvent={openTimelineEvent} scenes={(data.scenes ?? []).filter(item => item.storyId === selectedStory.id && item.status !== "archived" && (item.universeId === activeUniverseId || (!item.universeId && activeUniverseId === canonUniverseId) || (activeUniverseId !== canonUniverseId && (item.universeId === canonUniverseId || !item.universeId) && !(data.scenes ?? []).some(override => override.universeId === activeUniverseId && override.baseSceneId === item.id))))} onNewScene={() => openScene()} onEditScene={openScene} entities={selectedStoryEntities} relations={selectedStoryRelations} mapLayout={(data.mapLayouts ?? []).find(item => item.storyId === selectedStory.id)} onSaveMapLayout={layout => setData(prev => ({ ...prev, mapLayouts: [...(prev.mapLayouts ?? []).filter(item => item.storyId !== selectedStory.id), layout] }))} onNewRelation={() => openRelation()} onEditRelation={openRelation} onBack={returnToLibrary} entityTypes={(data.entityTypes ?? []).filter(item => !item.archived && (!item.storyId || item.storyId === selectedStory.id))} onCreateEntityType={name => setData(prev => ({ ...prev, entityTypes: [...(prev.entityTypes ?? []), { id: uid(), name, storyId: selectedStory.id, description: "", schemaVersion: 1, fields: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }] }))} onEditStory={() => openStory(selectedStory)} onNewCharacter={() => openCharacter()} onEditCharacter={openCharacter} onNewNote={() => openNote()} onEditNote={openNote} onNewEntity={() => openEntity()} onEditEntity={openEntity} onOpenAssistant={openBookAssistant}/>}
          {(section === "book" || section.startsWith("book")) && !selectedStory && <EmptyState title="Книга не найдена" text="Вернись в библиотеку и выбери другую историю."/>}
          {section === "characters" && <Characters characters={data.characters.filter(item => item.storyId === selectedStory?.id && !item.baseCharacterId)} stories={[selectedStory!].filter(Boolean)} onNew={() => openCharacter()} onEdit={openCharacter} onSaveLayout={(character, layout) => setData(prev => ({ ...prev, characters: prev.characters.map(item => item.id === (character.sourceRecordId ?? character.id) ? { ...item, cardLayout: layout } : item) }))}/>}
          {section === "ideas" && <Ideas notes={data.notes.filter(item => item.storyId === selectedStory?.id)} stories={[selectedStory!].filter(Boolean)} onNew={() => openNote()} onEdit={openNote}/>}
          {section === "commonIdeas" && <Ideas notes={data.notes.filter(n => !n.storyId && n.kind === "idea")} stories={data.stories} onNew={() => { setEditingNote({ id: "", title: "", text: "", category: "Идея", storyId: "", kind: "idea" }); setModal("note"); }} onEdit={openNote}/>}
          {section === "commonNotes" && <Ideas notes={data.notes.filter(n => !n.storyId && n.kind !== "idea")} stories={data.stories} onNew={() => { setEditingNote({ id: "", title: "", text: "", category: "Заметка", storyId: "", kind: "note" }); setModal("note"); }} onEdit={openNote}/>}
          {section === "trash" && <TrashPage entries={data.trash} onRestore={entry => setData(prev => { const payload = entry.payload as any; const next = { ...prev, trash: prev.trash.filter(x => x.id !== entry.id) }; if (entry.type === "story") next.stories = [payload, ...prev.stories]; else if (entry.type === "character") next.characters = [payload, ...prev.characters]; else next.notes = [payload, ...prev.notes]; return next; })} onPermanentDelete={id => setData(prev => { const entry = prev.trash.find(x => x.id === id); return { ...prev, trash: prev.trash.filter(x => x.id !== id), ...(entry?.type === "story" ? { characters: prev.characters.map(x => x.storyId === (entry.payload as Story).id ? { ...x, storyId: "" } : x), notes: prev.notes.map(x => x.storyId === (entry.payload as Story).id ? { ...x, storyId: "" } : x) } : {}) }; })}/>}
          {section === "studio" && <StudioWorkspace data={data} storyId={selectedStoryId ?? data.stories[0]?.id ?? null} onDataChange={setData} onStoryChange={setSelectedStoryId} onNewNote={() => openNote()} onEditNote={openNote}/> }
          {section === "plot" && <PlotEditor stories={data.stories} scenes={data.scenes ?? []} choices={data.choices ?? []} selectedStoryId={selectedStoryId} onStoryChange={setSelectedStoryId} onNewScene={() => { if (selectedStoryId) openScene(); }} onEditScene={openScene} onDeleteScene={deleteScene} onNewChoice={sceneId => openChoice(sceneId)} onEditChoice={(sceneId, choice) => openChoice(sceneId, choice)} variables={(data.plotVariables ?? []).filter(variable => variable.storyId === selectedStoryId)} onSaveVariables={variables => setData(prev => { const keys = new Set(variables.map(variable => variable.key)); return { ...prev, plotVariables: [...(prev.plotVariables ?? []).filter(variable => variable.storyId !== selectedStoryId), ...variables], choices: (prev.choices ?? []).map(choice => ({ ...choice, conditions: choice.conditions.filter(condition => !("path" in condition) || keys.has(condition.path.replace(/^variables\\./, ""))), effects: choice.effects.filter(effect => keys.has(effect.variable)) })) }; })}/>}
          {section === "world" && <Placeholder icon={Globe2} title="Энциклопедия мира" description="Собирай в одном месте страны, города, правила магии, исторические события и локации." detail="Раздел будет связан с историями и персонажами."/>}
          {section === "assets" && <AssetsLibrary data={data} storyId={selectedStoryId ?? data.stories[0]?.id ?? null} onDataChange={setData}/>}
          {section === "publishing" && <ImportExportStudio data={data} onDataChange={setData} storyId={selectedStoryId ?? data.stories[0]?.id ?? null}/>}
          {section === "previewTesting" && <PreviewTestingStudio data={data} onDataChange={setData} storyId={selectedStoryId ?? data.stories[0]?.id ?? null}/>}
          {section === "assistant" && <Assistant data={selectedStory ? { ...data, chats: data.chats.filter(chat => chat.storyId === selectedStory.id), memories: (data.memories ?? []).filter(memory => memory.storyId === selectedStory.id), assets: (data.assets ?? []).filter(asset => asset.storyId === selectedStory.id || !asset.storyId) } : data} onDataChange={setData} storyId={selectedStory?.id ?? null}/>} 
          {section === "aiWorkbench" && <AIWorkbench data={selectedStory ? { ...data, memories: (data.memories ?? []).filter(memory => memory.storyId === selectedStory.id), chats: data.chats.filter(chat => chat.storyId === selectedStory.id) } : data} onDataChange={setData} storyId={selectedStoryId ?? data.stories[0]?.id ?? null} onStoryChange={setSelectedStoryId} universeId={selectedStory?.activeUniverseId ?? (data.universes ?? []).find(item => item.storyId === (selectedStoryId ?? data.stories[0]?.id) && item.kind === "canon")?.id ?? ""}/> }
          {section === "settings" && selectedStory && <section className="book-settings-page">
            <div className="section-title-row"><div><div className="eyebrow">НАСТРОЙКИ ПРОЕКТА</div><h2>{selectedStory.title}</h2><p>Параметры относятся только к этой книге.</p></div><button className="secondary-button" onClick={() => navigateBookSection("book")}>← К обзору книги</button></div>
            <div className="panel book-settings-panel"><StoryForm initial={selectedStory} onSave={form => setData(prev => ({ ...prev, stories: prev.stories.map(story => story.id === selectedStory.id ? { ...story, ...form, updatedAt: new Date().toISOString() } : story) }))} onCancel={() => navigateBookSection("book")}/></div>
            <div className="panel book-settings-info"><h3>Изоляция проекта</h3><p>Персонажи, сцены, заметки, материалы мира, связи, альтернативы и чаты ИИ остаются привязаны к этой книге. Общие идеи и заметки находятся в библиотеке и не переносятся сюда автоматически.</p></div>
            <div className="panel book-danger-zone"><h3>Управление данными книги</h3><p>Очистка удалит все сцены, персонажей, заметки, материалы мира, связи, хронологию, чаты, память ИИ, вложения и настройки этой книги, но сохранит саму книгу.</p><div className="book-danger-actions"><button className="secondary-button" onClick={() => clearBookData(selectedStory.id)}>Полностью обнулить книгу</button><button className="danger-button" onClick={() => clearBookData(selectedStory.id, true)}>Удалить книгу и все данные</button></div></div>
          </section>}
          {section === "settings" && !selectedStory && <><WorkspaceSettings value={layoutConfig} onChange={setLayoutConfig}/><SettingsPage data={data} onExport={() => exportBackup(data)} onRestore={setData} onReset={() => { if (confirm("Вернуть демонстрационные данные? Текущие данные будут заменены.")) setData((awaitlessInitial())); }}/></>}
        </div>
      </main>

      {modal && <Modal title={modal === "story" ? (editingStory ? "Редактировать историю" : "Новая история") : modal === "character" ? (editingCharacter?.id ? "Карточка персонажа" : "Новый персонаж") : modal === "note" ? (editingNote?.id ? "Редактировать заметку" : "Новая заметка") : modal === "entity" ? (editingEntity?.id ? "Редактировать материал мира" : "Новый материал мира") : (modal === "scene" ? (editingScene?.id ? "Редактировать сцену" : "Новая сцена") : modal === "choice" ? (editingChoice?.id ? "Редактировать выбор" : "Новый выбор") : modal === "timelineEvent" ? (editingTimelineEvent?.id ? "Редактировать событие" : "Новое событие") : modal === "calendar" ? (editingCalendar?.id ? "Редактировать календарь" : "Новый календарь") : (editingRelation?.id ? "Редактировать связь" : "Новая связь"))} onClose={closeModal}>
        {modal === "story" && <StoryForm initial={editingStory} onSave={saveStory} onCancel={closeModal} onDelete={editingStory ? () => deleteStory(editingStory.id) : undefined}/>}
        {modal === "character" && <CharacterForm initial={editingCharacter} stories={data.stories} templates={(data.characterTemplates ?? []).filter(template => template.storyId === (selectedStoryId ?? editingCharacter?.storyId ?? data.stories[0]?.id))} onSaveTemplate={saveCharacterTemplate} activeUniverseId={section === "book" ? activeUniverseId : ""} canonUniverseId={section === "book" ? canonUniverseId : ""} activeUniverseName={selectedStoryUniverses.find(item => item.id === activeUniverseId)?.name ?? "Канон"} onSave={saveCharacter} onCancel={closeModal} onDelete={editingCharacter ? () => deleteCharacter((editingCharacter.sourceRecordId ?? editingCharacter.id)) : undefined}/>}
        {modal === "note" && <NoteForm initial={editingNote} stories={data.stories} onSave={saveNote} onCancel={closeModal} onDelete={editingNote?.id ? () => deleteNote(editingNote.id) : undefined}/>}
        {modal === "entity" && editingEntity && <WorldEntityForm initial={editingEntity} storyId={selectedStoryId ?? editingEntity.storyId} activeUniverseId={section === "book" ? activeUniverseId : ""} canonUniverseId={section === "book" ? canonUniverseId : ""} activeUniverseName={selectedStoryUniverses.find(item => item.id === activeUniverseId)?.name ?? "Канон"} entityTypes={[...WORLD_ENTITY_TYPES, ...(data.entityTypes ?? []).filter(item => !item.archived && (!item.storyId || item.storyId === (selectedStoryId ?? editingEntity.storyId))).map(item => ({ id: item.id, label: item.name }))]} fieldTemplates={(data.entityFieldTemplates ?? []).filter(template => template.storyId === (selectedStoryId ?? editingEntity.storyId))} onSave={saveEntity} onSaveTemplate={saveEntityFieldTemplate} onCancel={closeModal} onArchive={editingEntity.id ? () => archiveEntity(editingEntity.sourceRecordId ?? editingEntity.id) : undefined}/>}
        {modal === "scene" && editingScene && <PlotSceneForm initial={editingScene} storyId={selectedStoryId ?? editingScene.storyId} activeUniverseId={activeUniverseId} canonUniverseId={canonUniverseId} activeUniverseName={selectedStoryUniverses.find(item => item.id === activeUniverseId)?.name ?? "Канон"} onSave={saveScene} onCancel={closeModal} onDelete={editingScene.id ? () => deleteScene(editingScene.id) : undefined}/>}
        {modal === "choice" && editingChoice && <PlotChoiceForm initial={editingChoice} scenes={(data.scenes ?? []).filter(item => item.storyId === ((data.scenes ?? []).find(scene => scene.id === editingChoice.sceneId)?.storyId ?? selectedStoryId ?? ""))} variables={(data.plotVariables ?? []).filter(variable => variable.storyId === ((data.scenes ?? []).find(scene => scene.id === editingChoice.sceneId)?.storyId ?? selectedStoryId ?? ""))} onSave={saveChoice} onCancel={closeModal}/>}
        {modal === "relation" && editingRelation && <RelationForm initial={editingRelation} storyId={selectedStoryId ?? editingRelation.storyId} activeUniverseId={section === "book" ? activeUniverseId : ""} canonUniverseId={section === "book" ? canonUniverseId : ""} activeUniverseName={selectedStoryUniverses.find(item => item.id === activeUniverseId)?.name ?? "Канон"} endpoints={[...selectedStoryCharacters.map(item => ({ id: item.id, label: item.name })), ...selectedStoryEntities.map(item => ({ id: item.id, label: item.title }))]} onSave={saveRelation} onCancel={closeModal} onDelete={editingRelation.id && (section !== "book" || activeUniverseId === canonUniverseId || Boolean(editingRelation.sourceRecordId)) ? () => deleteRelation(editingRelation.sourceRecordId ?? editingRelation.id) : undefined}/>}
        {modal === "timelineEvent" && editingTimelineEvent && <TimelineEventForm initial={editingTimelineEvent} storyId={selectedStoryId ?? editingTimelineEvent.storyId} activeUniverseId={activeUniverseId} canonUniverseId={canonUniverseId} activeUniverseName={selectedStoryUniverses.find(item => item.id === activeUniverseId)?.name ?? "Канон"} calendars={(data.calendars ?? []).filter(item => item.storyId === (selectedStoryId ?? editingTimelineEvent.storyId))} participants={[...data.characters.filter(item => item.storyId === (selectedStoryId ?? editingTimelineEvent.storyId)).map(item => ({ id: item.id, label: item.name, kind: "Персонаж" })), ...selectedStoryEntities.map(item => ({ id: item.id, label: item.title, kind: "Материал мира" }))]} onSave={saveTimelineEvent} onCancel={closeModal} onDelete={editingTimelineEvent.id ? () => deleteTimelineEvent(editingTimelineEvent.id) : undefined}/>}
        {modal === "calendar" && editingCalendar && <CalendarForm initial={editingCalendar} storyId={selectedStoryId ?? editingCalendar.storyId} onSave={saveCalendar} onCancel={closeModal} onDelete={editingCalendar.id ? () => deleteCalendar(editingCalendar.id) : undefined}/>}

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
    {stories.length ? <div className="story-grid">{stories.map((s,i)=><button className="story-card" key={s.id} onClick={()=>onEdit(s)}><div className={`story-card-art art-${i%3}`} style={s.coverImage ? { backgroundImage: `linear-gradient(180deg,transparent 45%,rgba(0,0,0,.72)),url(${s.coverImage})`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}>{!s.coverImage && <BookOpen size={32}/>}<span>{s.genre}</span></div><div className="story-card-body"><div className="card-topline"><span className={`status-pill ${s.status==="Идея"?"idea":s.status==="Завершена"?"done":""}`}>{s.status}</span><MoreHorizontal size={17}/></div><h3>{s.title}</h3><p>{s.description}</p><div className="card-footer"><span><Clock3 size={12}/> {s.updatedAt}</span><ArrowUpRight size={15}/></div></div></button>)}</div> : <EmptyState title="Ничего не найдено" text="Попробуй изменить поисковый запрос или создай новую историю."/>}
  </>;
}

function BookWorkspace({ initialTab = "overview", onTabChange, story, activeUniverseId, onSelectUniverse, universeStats, universeDiffs, onSyncUniverseFields, onPromoteUniverseFields, onCreateMergedCanon, characters, onUpdateCharacterLayout, notes, timelineEvents, calendars, onNewCalendar, onEditCalendar, onNewTimelineEvent, onEditTimelineEvent, scenes, onNewScene, onEditScene, entities, entityTypes, onCreateEntityType, relations, mapLayout, onSaveMapLayout, onNewRelation, onEditRelation, onBack, onEditStory, onNewCharacter, onEditCharacter, onNewNote, onEditNote, onNewEntity, onEditEntity, onOpenAssistant, universes, onCreateUniverse, revisions, onRestoreRevision, onUpdateScene, comments, onAddComment, onSetCommentStatus, auditLog }: {
  initialTab?: "overview" | "characters" | "notes" | "plot" | "editor" | "history" | "world" | "relations" | "map" | "timeline" | "universes"; onTabChange: (tab: "overview" | "characters" | "notes" | "plot" | "editor" | "history" | "world" | "relations" | "map" | "timeline" | "universes") => void; story: Story; activeUniverseId: string; onSelectUniverse: (universeId: string) => void; universeStats: Array<{ universeId: string; total: number; broken: number; characters: { total: number; inherited: number; overrides: number; localOnly: number; broken: number }; entities: { total: number; inherited: number; overrides: number; localOnly: number; broken: number }; relations: { total: number; inherited: number; overrides: number; localOnly: number; broken: number }; scenes: { total: number; inherited: number; overrides: number; localOnly: number; broken: number }; events: { total: number; inherited: number; overrides: number; localOnly: number; broken: number } }>;
  universeDiffs: Array<{ universeId: string; overrideId: string; baseRecordId: string; category: string; title: string; fields: Array<{ name: string; before: string; after: string }> }>;
  onSyncUniverseFields: (universeId: string, category: string, overrideId: string, fieldNames: string[]) => void; onPromoteUniverseFields: (universeId: string, category: string, overrideId: string, fieldNames: string[]) => void; onCreateMergedCanon: (name: string, description: string, sourceUniverseIds: string[]) => void;
  characters: Character[]; onUpdateCharacterLayout: (character: Character, layout: { order: string[]; hidden: string[] }) => void; notes: Note[]; timelineEvents: TimelineEvent[]; calendars: CalendarDefinition[]; universes: Universe[]; onCreateUniverse: (kind: Universe["kind"], name: string, description: string) => void; onNewCalendar: () => void; onEditCalendar: (calendar: CalendarDefinition) => void; onNewTimelineEvent: () => void; onEditTimelineEvent: (event: TimelineEvent) => void; scenes: PlotScene[]; onNewScene: () => void; onEditScene: (scene: PlotScene) => void; entities: KnowledgeEntity[]; relations: Relation[];
  entityTypes: EntityTypeDefinition[]; onCreateEntityType: (name: string) => void;
  mapLayout?: RelationshipMapLayout; onSaveMapLayout: (layout: RelationshipMapLayout) => void;
  onNewRelation: () => void; onEditRelation: (relation: Relation) => void;
  onBack: () => void; onEditStory: () => void;
  onNewCharacter: () => void; onEditCharacter: (character: Character) => void;
  onNewNote: () => void; onEditNote: (note: Note) => void; onNewEntity: () => void; onEditEntity: (entity: KnowledgeEntity) => void; onOpenAssistant: () => void;
  revisions: MaterialRevision[]; onRestoreRevision: (revision: MaterialRevision) => void; onUpdateScene: (scene: PlotScene) => void; comments: TextComment[]; onAddComment: (comment: Omit<TextComment, "id" | "createdAt">) => void; onSetCommentStatus: (id: string, status: TextComment["status"]) => void; auditLog: AuditEntry[];
}) {
  const [tab, setTab] = useState<"overview" | "characters" | "notes" | "plot" | "world" | "relations" | "map" | "timeline" | "universes" | "editor" | "history">(initialTab);
  useEffect(() => { setTab(initialTab); }, [initialTab]);
  const changeTab = (next: typeof tab) => { setTab(next); onTabChange(next); };
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const visibleEntities = typeFilter === "all" ? entities : entities.filter(entity => entity.typeId === typeFilter);
  return <section className="book-workspace">
    <div className="book-workspace-top">
      <button className="text-button" onClick={onBack}>← Все истории</button>
      <button className="secondary-button" onClick={onEditStory}><Settings size={15}/> Настройки книги</button>
    </div>
    <div className="book-hero">
      <div className="book-cover" style={story.coverImage ? { backgroundImage: `linear-gradient(180deg,transparent 45%,rgba(0,0,0,.68)),url(${story.coverImage})`, backgroundSize: "cover", backgroundPosition: "center" } : undefined}>{!story.coverImage && <><BookOpen size={38}/><span>STORY<br/>STUDIO</span></>}</div>
      <div className="book-hero-copy">
        <div className="eyebrow">МАСТЕРСКАЯ КНИГИ</div>
        <h1>{story.title}</h1>
        <div className="book-meta"><span>{story.genre || "Жанр не указан"}</span><span className="status-pill">{story.status}</span></div>
        <p>{story.description || "Пока здесь только название. Добавь описание, чтобы зафиксировать замысел книги."}</p>
      </div>
    </div>
    <div className="book-tabs" role="tablist" aria-label="Разделы книги">
      <button className={tab === "overview" ? "active" : ""} onClick={() => changeTab("overview")}>Обзор</button>
      <button className={tab === "characters" ? "active" : ""} onClick={() => changeTab("characters")}>Персонажи <span>{characters.length}</span></button>
      <button className={tab === "notes" ? "active" : ""} onClick={() => changeTab("notes")}>Заметки и идеи <span>{notes.length}</span></button>
      <button className={tab === "plot" ? "active" : ""} onClick={() => changeTab("plot")}>Сюжет <span>{scenes.length}</span></button>
      <button className={tab === "editor" ? "active" : ""} onClick={() => changeTab("editor")}>Редактор</button>
      <button className={tab === "history" ? "active" : ""} onClick={() => changeTab("history")}>История <span>{revisions.length}</span></button>
      <button className={tab === "world" ? "active" : ""} onClick={() => changeTab("world")}>Энциклопедия <span>{entities.length}</span></button>
      <button className={tab === "relations" ? "active" : ""} onClick={() => changeTab("relations")}>Связи <span>{relations.length}</span></button>
      <button className={tab === "map" ? "active" : ""} onClick={() => changeTab("map")}>Карта</button>
      <button className={tab === "timeline" ? "active" : ""} onClick={() => changeTab("timeline")}>Хронология <span>{timelineEvents.length}</span></button>
      <button className={tab === "universes" ? "active" : ""} onClick={() => changeTab("universes")}>Канон и альтернативы <span>{universes.length}</span></button>
    </div>
    {tab === "overview" && <>
      <div className="book-stat-grid">
        <button onClick={() => changeTab("characters")}><Users size={19}/><strong>{characters.length}</strong><span>Персонажей</span></button>
        <button onClick={() => changeTab("notes")}><FileText size={19}/><strong>{notes.length}</strong><span>Заметок и идей</span></button>
        <button onClick={() => changeTab("world")}><Globe2 size={19}/><strong>{entities.length}</strong><span>Материалов мира</span></button>
        <button onClick={() => changeTab("relations")}><GitBranch size={19}/><strong>{relations.length}</strong><span>Связей</span></button>
        <button onClick={() => changeTab("plot")}><PanelsTopLeft size={19}/><strong>{scenes.length}</strong><span>Сцен</span></button>
        <button onClick={() => changeTab("timeline")}><Clock3 size={19}/><strong>{timelineEvents.length}</strong><span>Событий</span></button>
        <button onClick={onOpenAssistant}><Bot size={19}/><strong>ИИ</strong><span>Открыть помощника</span></button>
      </div>
      <div className="book-columns">
        <section className="panel book-panel">
          <div className="panel-heading"><div><h3>Состав истории</h3><p>Персонажи, которые уже появились в книге</p></div><button className="text-button" onClick={() => changeTab("characters")}>Все</button></div>
          {characters.length ? characters.slice(0,4).map((item,index) => <button className="book-list-row" key={item.id} onClick={() => onEditCharacter(item)}><span className={`book-avatar book-avatar-${index%4}`}>{item.name.slice(0,1).toUpperCase()}</span><span><b>{item.name}</b><small>{item.role || "Роль пока не указана"}</small></span><ArrowUpRight size={15}/></button>) : <p className="book-empty">Пока нет персонажей. Создай первого героя.</p>}
          <button className="secondary-button book-add-button" onClick={onNewCharacter}><Plus size={15}/> Добавить персонажа</button>
        </section>
        <section className="panel book-panel">
          <div className="panel-heading"><div><h3>Рабочие заметки</h3><p>Идеи и материалы этой книги</p></div><button className="text-button" onClick={() => changeTab("notes")}>Все</button></div>
          {notes.length ? notes.slice(0,4).map(item => <button className="book-note-row" key={item.id} onClick={() => onEditNote(item)}><span className="book-note-icon"><Lightbulb size={16}/></span><span><b>{item.title}</b><small>{item.category}</small></span><ArrowUpRight size={15}/></button>) : <p className="book-empty">Заметок пока нет. Сохрани первую идею.</p>}
          <button className="secondary-button book-add-button" onClick={onNewNote}><Plus size={15}/> Добавить заметку</button>
        </section>
      </div>
    </>}
    {tab === "characters" && <section className="book-tab-content">
      <div className="section-title-row"><div><h2>Персонажи книги</h2><p>В этой подборке только герои выбранной истории.</p></div><button className="primary-button" onClick={onNewCharacter}><Plus size={15}/> Новый персонаж</button></div>
      {characters.length ? <div className="character-grid">{characters.map((item,index) => <CharacterCard key={item.id} character={item} index={index} onOpen={() => onEditCharacter(item)} onSaveLayout={layout => onUpdateCharacterLayout(item, layout)}/>)}</div> : <EmptyState title="В этой книге пока нет персонажей" text="Добавь первого героя — он появится только в этой истории."/>}
    </section>}
    {tab === "notes" && <section className="book-tab-content">
      <div className="section-title-row"><div><h2>Заметки и идеи</h2><p>Материалы, привязанные к этой книге.</p></div><button className="primary-button" onClick={onNewNote}><Plus size={15}/> Новая заметка</button></div>
      {notes.length ? <div className="notes-grid">{notes.map((item,index) => <button className={`note-card note-${index%3}`} key={item.id} onClick={() => onEditNote(item)}><div className="note-meta"><span>{item.category}</span><FileText size={16}/></div><h3>{item.title}</h3><p>{item.text || "Нет текста"}</p></button>)}</div> : <EmptyState title="Пока нет заметок" text="Добавь идею, вопрос или черновик для этой книги."/>}
    </section>}

    {tab === "plot" && <section className="book-tab-content">
      <div className="section-title-row"><div><h2>Сцены и главы</h2><p>Собирай текст истории по отдельным сценам. Начни с черновика и дополняй его позже.</p></div><button className="primary-button" onClick={onNewScene}><Plus size={15}/> Новая сцена</button></div>
      {scenes.length ? <div className="notes-grid">{[...scenes].sort((a,b) => a.order - b.order).map((scene,index) => <button className={`note-card note-${index%3}`} key={scene.id} onClick={() => onEditScene(scene)}><div className="note-meta"><span>{scene.format === "prose" ? "Проза" : scene.format === "script" ? "Сценарий" : "Интерактивная сцена"}</span><span>{scene.status === "ready" ? "Готово" : "Черновик"}</span></div><h3>{scene.title}</h3><p>{scene.body || "Текст сцены пока не добавлен."}</p></button>)}</div> : <EmptyState title="Сюжет пока пуст" text="Создай первую сцену или главу — она появится в мастерской этой книги."/>}
    </section>}

    {tab === "editor" && <TextEditor scenes={scenes} comments={comments} onSave={onUpdateScene} onAddComment={onAddComment} onSetCommentStatus={onSetCommentStatus}/>}
    {tab === "history" && <RevisionHistory revisions={revisions} auditLog={auditLog} onRestore={onRestoreRevision}/>}
    {tab === "timeline" && <TimelinePanel events={timelineEvents} characters={characters} entities={entities} calendars={calendars} onNew={onNewTimelineEvent} onEdit={onEditTimelineEvent} onNewCalendar={onNewCalendar} onEditCalendar={onEditCalendar}/>}
    {tab === "universes" && <UniversePanel universes={universes} activeUniverseId={activeUniverseId} stats={universeStats} differences={universeDiffs} onSyncFields={onSyncUniverseFields} onPromoteFields={onPromoteUniverseFields} onSelect={onSelectUniverse} onCreate={onCreateUniverse} onCreateMergedCanon={onCreateMergedCanon}/>}
    {tab === "relations" && <RelationsPanel relations={relations} characters={characters} entities={entities} onNewRelation={onNewRelation} onEditRelation={onEditRelation}/>}
    {tab === "map" && <RelationshipMap storyId={story.id} characters={characters} entities={entities} relations={relations.filter(item => !item.hidden)} layout={mapLayout} onSaveLayout={onSaveMapLayout}/>}
    {tab === "world" && <section className="book-tab-content">
      <div className="section-title-row"><div><h2>Энциклопедия мира</h2><p>Локации, организации, предметы и пользовательские типы материалов.</p></div><div className="section-actions"><button className="secondary-button" onClick={() => { const name = window.prompt("Название нового типа материала"); if (name?.trim()) onCreateEntityType(name.trim()); }}>Создать тип</button><button className="primary-button" onClick={onNewEntity}><Plus size={15}/> Новый материал</button></div></div>
      <div className="world-type-strip"><button className={typeFilter === "all" ? "active" : ""} onClick={() => setTypeFilter("all")}><span>Все материалы</span><small>{entities.length}</small></button>{[...WORLD_ENTITY_TYPES, ...entityTypes.map(type => ({ id: type.id, label: type.name }))].map(type => <button className={typeFilter === type.id ? "active" : ""} key={type.id} onClick={() => setTypeFilter(type.id)}><span>{type.label}</span><small>{entities.filter(entity => entity.typeId === type.id).length}</small></button>)}</div>
      {visibleEntities.length ? <div className="world-entity-grid">{visibleEntities.map(entity => <button className="world-entity-card" key={entity.id} onClick={() => onEditEntity(entity)}>{entity.imageDataUrl && <div className="world-entity-image" style={{ backgroundImage: `url(${entity.imageDataUrl})` }}/>}<div className="world-entity-kind">{WORLD_ENTITY_TYPES.find(type => type.id === entity.typeId)?.label ?? entityTypes.find(type => type.id === entity.typeId)?.name ?? "Пользовательский тип"}</div><h3>{entity.title}</h3><p>{typeof entity.fields.description === "string" ? entity.fields.description : "Описание пока не добавлено."}</p>{entity.tags.length > 0 && <div className="world-entity-tags">{entity.tags.map(tag => <span key={tag}>{tag}</span>)}</div>}<span className="world-entity-open">Открыть карточку <ArrowUpRight size={13}/></span></button>)}</div> : <EmptyState title={entities.length ? "В этой категории пока пусто" : "Энциклопедия пока пуста"} text={entities.length ? "Выбери другую категорию или добавь новый материал." : "Добавь первую локацию, организацию, предмет или событие — и собери собственную базу знаний."}/>}
    </section>}
  </section>;
}


type CharacterCardBlock = "portrait" | "role" | "name" | "traits" | "custom";
const DEFAULT_CHARACTER_CARD_ORDER: CharacterCardBlock[] = ["portrait","role","name","traits","custom"];
function CharacterCard({ character, index, onOpen, onSaveLayout }: { character: Character; index: number; onOpen: () => void; onSaveLayout: (layout: { order: string[]; hidden: string[] }) => void }) {
  const [editingLayout, setEditingLayout] = useState(false);
  const layout = character.cardLayout ?? { order: DEFAULT_CHARACTER_CARD_ORDER, hidden: [] };
  const order = [...layout.order.filter(key => DEFAULT_CHARACTER_CARD_ORDER.includes(key as CharacterCardBlock)), ...DEFAULT_CHARACTER_CARD_ORDER.filter(key => !layout.order.includes(key))];
  const hidden = new Set(layout.hidden);
  const labels: Record<CharacterCardBlock,string> = { portrait: "Портрет", role: "Роль", name: "Имя", traits: "Краткое описание", custom: "Пользовательские поля" };
  const move = (key: string, direction: -1 | 1) => {
    const next = [...order], position = next.indexOf(key), target = position + direction;
    if (target < 0 || target >= next.length) return;
    [next[position], next[target]] = [next[target], next[position]];
    onSaveLayout({ order: next, hidden: [...hidden] });
  };
  const toggle = (key: string, visible: boolean) => onSaveLayout({ order, hidden: visible ? [...hidden].filter(item => item !== key) : [...hidden, key] });
  const renderBlock = (key: string) => {
    if (hidden.has(key)) return null;
    if (key === "portrait") return <div className={`character-monogram mono-${index%4}`} style={character.avatarImage ? { backgroundImage: `url(${character.avatarImage})`, backgroundSize: "cover", backgroundPosition: "center", color: "transparent" } : undefined}>{character.avatarImage ? null : character.name.split(" ").map(part => part[0]).slice(0,2).join("")}</div>;
    if (key === "role") return <span className="character-role">{character.role || "Роль не указана"}</span>;
    if (key === "name") return <h3>{character.name}</h3>;
    if (key === "traits") return <p>{character.traits || character.notes || "Карточка персонажа пока не заполнена."}</p>;
    if (key === "custom") return <div className="character-card-custom-fields">{character.customFields?.filter(field=>field.name.trim()).slice(0,5).map(field=><span className="character-custom-preview" key={field.id}><b>{field.name}:</b> {field.type==="boolean"?(field.value?"Да":"Нет"):String(field.value??"—")}</span>)}</div>;
    return null;
  };
  return <article className={`character-card character-card-surface ${editingLayout ? "is-layout-editing" : ""}`}>
    <div className="character-card-content" onClick={editingLayout ? undefined : onOpen} role={editingLayout ? undefined : "button"} tabIndex={editingLayout ? -1 : 0} onKeyDown={event => { if (!editingLayout && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); onOpen(); } }}>
      {order.map(key => <div className={`character-card-block character-card-block-${key}`} key={key}>{renderBlock(key)}</div>)}
      {!editingLayout && <ArrowUpRight className="character-arrow" size={16}/>}
    </div>
    <div className="character-card-toolbar">
      <button type="button" className={editingLayout ? "primary-button" : "secondary-button"} onClick={() => setEditingLayout(value => !value)}>{editingLayout ? "Готово" : "Настроить карточку"}</button>
      {editingLayout && <button type="button" className="secondary-button" onClick={onOpen}>Шаблон и поля</button>}
    </div>
    {editingLayout && <div className="character-card-layout-panel">
      <b>Состав и порядок блоков</b>
      <p>Настройка влияет только на отображение этой карточки, не меняя данные персонажа.</p>
      {order.map((key,position) => <div className="character-card-layout-row" key={key}>
        <label><input type="checkbox" checked={!hidden.has(key)} onChange={event => toggle(key,event.target.checked)}/><span>{labels[key as CharacterCardBlock]}</span></label>
        <div><button type="button" disabled={position===0} onClick={() => move(key,-1)} aria-label={`Переместить ${labels[key as CharacterCardBlock]} выше`}>↑</button><button type="button" disabled={position===order.length-1} onClick={() => move(key,1)} aria-label={`Переместить ${labels[key as CharacterCardBlock]} ниже`}>↓</button></div>
      </div>)}
      <button type="button" className="secondary-button character-card-template-link" onClick={onOpen}>Изменить шаблон и поля</button>
    </div>}
  </article>;
}

function calendarYearStartOrdinal(calendar: CalendarDefinition, yearIndex: number): number {
  const yearLength = calendar.monthLengths.reduce((sum, length) => sum + length, 0);
  const leap = calendar.rules?.leapYear;
  const validLeapRule = leap && Number.isInteger(leap.every) && leap.every >= 2 && Number.isInteger(leap.month) && leap.month >= 1 && leap.month <= calendar.monthLengths.length && Number.isInteger(leap.extraDays) && leap.extraDays > 0;
  const leapYearsBefore = validLeapRule ? Math.floor((yearIndex - 1) / leap!.every) + 1 : 0;
  return (calendar.epochOffsetDays ?? 0) + yearIndex * yearLength + (validLeapRule ? leapYearsBefore * leap!.extraDays : 0);
}

function calendarDateOrdinal(calendar: CalendarDefinition, date: { year: number; month: number; day: number }): number | null {
  const yearLength = calendar.monthLengths.reduce((sum, length) => sum + length, 0);
  if (!yearLength || date.month < 1 || date.month > calendar.monthLengths.length) return null;
  if (!Number.isSafeInteger(date.year) || (!calendar.hasYearZero && date.year === 0)) return null;
  const yearIndex = calendar.hasYearZero ? date.year : date.year > 0 ? date.year - 1 : date.year;
  const leap = calendar.rules?.leapYear;
  const validLeapRule = leap && Number.isInteger(leap.every) && leap.every >= 2 && Number.isInteger(leap.month) && leap.month >= 1 && leap.month <= calendar.monthLengths.length && Number.isInteger(leap.extraDays) && leap.extraDays > 0;
  const isLeapYear = Boolean(validLeapRule && ((yearIndex % leap!.every) + leap!.every) % leap!.every === 0);
  const monthLength = calendar.monthLengths[date.month - 1] + (isLeapYear && leap?.month === date.month ? leap.extraDays : 0);
  if (!Number.isInteger(date.day) || date.day < 1 || date.day > monthLength) return null;
  const leapDaysInEarlierMonths = isLeapYear && leap && date.month > leap.month ? leap.extraDays : 0;
  return calendarYearStartOrdinal(calendar, yearIndex) + calendar.monthLengths.slice(0, date.month - 1).reduce((sum, length) => sum + length, 0) + leapDaysInEarlierMonths + date.day - 1;
}

function calendarDateFromOrdinal(calendar: CalendarDefinition, ordinal: number): { year: number; month: number; day: number } | null {
  if (!Number.isSafeInteger(ordinal) || !calendar.monthLengths.length || calendar.monthLengths.some(length => !Number.isInteger(length) || length < 1)) return null;
  let low = -Number.MAX_SAFE_INTEGER;
  let high = Number.MAX_SAFE_INTEGER;
  let yearIndex: number | null = null;
  while (low <= high) {
    const middle = Math.floor(low + (high - low) / 2);
    const start = calendarYearStartOrdinal(calendar, middle);
    const next = calendarYearStartOrdinal(calendar, middle + 1);
    if (ordinal < start) high = middle - 1;
    else if (ordinal >= next) low = middle + 1;
    else { yearIndex = middle; break; }
  }
  if (yearIndex === null) return null;
  let dayOfYear = ordinal - calendarYearStartOrdinal(calendar, yearIndex);
  const leap = calendar.rules?.leapYear;
  const isLeapYear = Boolean(leap && Number.isInteger(leap.every) && leap.every >= 2 && Number.isInteger(leap.month) && leap.month >= 1 && leap.month <= calendar.monthLengths.length && Number.isInteger(leap.extraDays) && leap.extraDays > 0 && ((yearIndex % leap.every) + leap.every) % leap.every === 0);
  for (let index = 0; index < calendar.monthLengths.length; index++) {
    const monthLength = calendar.monthLengths[index] + (isLeapYear && leap?.month === index + 1 ? leap.extraDays : 0);
    if (dayOfYear < monthLength) {
      const year = calendar.hasYearZero ? yearIndex : yearIndex >= 0 ? yearIndex + 1 : yearIndex;
      return Number.isSafeInteger(year) ? { year, month: index + 1, day: dayOfYear + 1 } : null;
    }
    dayOfYear -= monthLength;
  }
  return null;
}

function formatCalendarDate(calendar: CalendarDefinition, date: { year: number; month: number; day: number }): string {
  const month = calendar.monthNames[date.month - 1] ?? String(date.month);
  const year = date.year < 0 ? `${Math.abs(date.year)} год до эпохи` : date.year === 0 ? "нулевой год" : `${date.year} год`;
  const ordinal = calendarDateOrdinal(calendar, date);
  const weekdays = calendar.dayNames ?? [];
  const weekday = ordinal !== null && weekdays.length
    ? `, ${weekdays[((ordinal % weekdays.length) + weekdays.length) % weekdays.length]}`
    : "";
  return `${date.day} ${month}${weekday}, ${year}`;
}

function TimelinePanel({ events, characters, entities, calendars, onNew, onEdit, onNewCalendar, onEditCalendar }: {
  events: TimelineEvent[]; characters: Character[]; entities: KnowledgeEntity[]; calendars: CalendarDefinition[];
  onNew: () => void; onEdit: (event: TimelineEvent) => void; onNewCalendar: () => void; onEditCalendar: (calendar: CalendarDefinition) => void;
}) {
  const [precisionFilter, setPrecisionFilter] = useState("all");
  const [personFilter, setPersonFilter] = useState("all");
  const [calendarFilter, setCalendarFilter] = useState("all");
  const [displayCalendarId, setDisplayCalendarId] = useState("");
  const displayCalendar = calendars.find(item => item.id === displayCalendarId);
  const names = new Map([...characters.map(item => [item.id, item.name] as const), ...entities.map(item => [item.id, item.title] as const)]);
  const sorted = [...events].filter(event => (precisionFilter === "all" || (event.datePrecision ?? "exact") === precisionFilter) && (calendarFilter === "all" || (event.calendarId ?? "none") === calendarFilter) && (personFilter === "all" || event.participantEntityIds.includes(personFilter)))
    .sort((a, b) => {
      const calendarA = calendars.find(item => item.id === a.calendarId);
      const calendarB = calendars.find(item => item.id === b.calendarId);
      if (calendarA && calendarB && a.calendarDate && b.calendarDate) {
        const ordinalA = calendarDateOrdinal(calendarA, a.calendarDate);
        const ordinalB = calendarDateOrdinal(calendarB, b.calendarDate);
        if (ordinalA !== null && ordinalB !== null) return ordinalA - ordinalB;
      }
      return (a.dateValue || "9999").localeCompare(b.dateValue || "9999");
    });
  function dateLabel(event: TimelineEvent) {
    if (event.datePrecision === "unknown") return "Дата неизвестна";
    const eventCalendar = calendars.find(item => item.id === event.calendarId);
    if (eventCalendar && event.calendarDate) {
      const start = formatCalendarDate(eventCalendar, event.calendarDate);
      const end = event.datePrecision === "range" && event.endCalendarDate ? formatCalendarDate(eventCalendar, event.endCalendarDate) : null;
      const original = end ? start + " — " + end : start;
      const startOrdinal = displayCalendar && displayCalendar.id !== eventCalendar.id ? calendarDateOrdinal(eventCalendar, event.calendarDate) : null;
      const endOrdinal = displayCalendar && displayCalendar.id !== eventCalendar.id && event.endCalendarDate ? calendarDateOrdinal(eventCalendar, event.endCalendarDate) : null;
      const convertedStart = startOrdinal === null || !displayCalendar ? null : calendarDateFromOrdinal(displayCalendar, startOrdinal);
      const convertedEnd = endOrdinal === null || !displayCalendar ? null : calendarDateFromOrdinal(displayCalendar, endOrdinal);
      const converted = convertedStart && displayCalendar
        ? ` · ${displayCalendar.name}: ${formatCalendarDate(displayCalendar, convertedStart)}${convertedEnd ? " — " + formatCalendarDate(displayCalendar, convertedEnd) : ""}`
        : "";
      return (event.datePrecision === "approximate" ? "Около " : "") + original + converted;
    }
    if (!event.dateValue) return "Дата не указана";
    const date = new Date(event.dateValue + "T00:00:00");
    const formatted = Number.isNaN(date.getTime()) ? event.dateValue : date.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
    if (event.datePrecision === "approximate") return "Около " + formatted;
    if (event.datePrecision === "range" && event.endDateValue) {
      const end = new Date(event.endDateValue + "T00:00:00");
      return formatted + " — " + (Number.isNaN(end.getTime()) ? event.endDateValue : end.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" }));
    }
    return formatted;
  }
  return <section className="book-tab-content timeline-section">
    <div className="section-title-row"><div><h2>Хронология истории</h2><p>Фиксируй события, настраивай календари и смотри личные линии персонажей.</p></div><div className="section-actions"><button className="secondary-button" onClick={onNewCalendar}><Plus size={14}/> Новый календарь</button><button className="primary-button" onClick={onNew}><Plus size={15}/> Новое событие</button></div></div>
    {calendars.length > 0 && <div className="timeline-calendar-list"><b>Календари истории</b>{calendars.map(calendar => <button key={calendar.id} onClick={() => onEditCalendar(calendar)}>{calendar.name} <span>{calendar.monthNames.length} месяцев · изменить</span></button>)}</div>}
    <div className="timeline-toolbar"><label>Личная линия<select value={personFilter} onChange={event => setPersonFilter(event.target.value)}><option value="all">Все события</option>{[...characters.map(item => ({id:item.id,name:item.name})), ...entities.map(item => ({id:item.id,name:item.title}))].map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Календарь<select value={calendarFilter} onChange={event => setCalendarFilter(event.target.value)}><option value="all">Все календари</option><option value="none">Без календаря</option>{calendars.map(calendar => <option key={calendar.id} value={calendar.id}>{calendar.name}</option>)}</select></label><label>Показывать даты также в<select value={displayCalendarId} onChange={event => setDisplayCalendarId(event.target.value)}><option value="">Не переводить</option>{calendars.map(calendar => <option key={calendar.id} value={calendar.id}>{calendar.name}</option>)}</select></label><label>Точность даты<select value={precisionFilter} onChange={event => setPrecisionFilter(event.target.value)}><option value="all">Все события</option><option value="exact">Точная дата</option><option value="approximate">Примерная дата</option><option value="range">Период</option><option value="unknown">Дата неизвестна</option></select></label><span>{sorted.length} из {events.length} событий</span></div>
    {sorted.length ? <div className="timeline-list">{sorted.map(event => <button className="timeline-event-card" key={event.id} onClick={() => onEdit(event)}><span className="timeline-date">{dateLabel(event)}</span><span className="timeline-event-copy"><strong>{event.title}</strong><span>{event.description || "Описание события пока не добавлено."}</span><small>{event.participantEntityIds.length ? "Участники: " + event.participantEntityIds.map(id => names.get(id) ?? "Неизвестный участник").join(", ") : "Участники не указаны"}{event.calendarId ? " · Календарь: " + (calendars.find(item => item.id === event.calendarId)?.name ?? "Неизвестный календарь") : ""}{event.locationEntityId ? " · Место: " + (names.get(event.locationEntityId) ?? "Неизвестная локация") : ""}</small></span><ArrowUpRight size={15}/></button>)}</div> : <EmptyState title={events.length ? "Нет событий с такой точностью даты" : "Хронология пока пуста"} text={events.length ? "Выбери другой фильтр, чтобы увидеть остальные события." : "Добавь первое событие — например, рождение героя, начало войны или важную встречу."}/>}
  </section>;
}

function UniversePanel({ universes, activeUniverseId, stats, differences, onSyncFields, onPromoteFields, onSelect, onCreate, onCreateMergedCanon }: { universes: Universe[]; activeUniverseId: string; differences: Array<{ universeId: string; overrideId: string; baseRecordId: string; category: string; title: string; fields: Array<{ name: string; before: string; after: string }> }>; onSyncFields: (universeId: string, category: string, overrideId: string, fieldNames: string[]) => void; onPromoteFields: (universeId: string, category: string, overrideId: string, fieldNames: string[]) => void; onCreateMergedCanon: (name: string, description: string, sourceUniverseIds: string[]) => void; stats: Array<{ universeId: string; total: number; broken: number; characters: { total: number; inherited: number; overrides: number; localOnly: number; broken: number }; entities: { total: number; inherited: number; overrides: number; localOnly: number; broken: number }; relations: { total: number; inherited: number; overrides: number; localOnly: number; broken: number }; scenes: { total: number; inherited: number; overrides: number; localOnly: number; broken: number }; events: { total: number; inherited: number; overrides: number; localOnly: number; broken: number } }>; onSelect: (universeId: string) => void; onCreate: (kind: Universe["kind"], name: string, description: string) => void }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [selectedFields, setSelectedFields] = useState<Record<string, string[]>>({});
  const [selectedSources, setSelectedSources] = useState<string[]>([]);
  const [mergedName, setMergedName] = useState("");
  const [mergedDescription, setMergedDescription] = useState("");
  const canon = universes.find(item => item.kind === "canon");
  const alternates = universes.filter(item => item.kind === "alternate");
  const conflictGroups = new Map<string, Set<string>>();
  differences.filter(item => selectedSources.includes(item.universeId)).forEach(item => item.fields.forEach(field => {
    const key = item.category + ":" + item.baseRecordId + ":" + field.name;
    const values = conflictGroups.get(key) ?? new Set<string>(); values.add(field.after); conflictGroups.set(key, values);
  }));
  const mergeConflictCount = Array.from(conflictGroups.values()).filter(values => values.size > 1).length;
  const submit = (kind: Universe["kind"]) => {
    if (!name.trim()) return;
    onCreate(kind, name.trim(), description.trim());
    setName("");
    setDescription("");
  };
  return <section className="book-tab-content">
    <div className="section-title-row"><div><h2>Канон и альтернативные вселенные</h2><p>Выбери рабочую версию. Сцены и события хронологии будут показываться отдельно для каждой вселенной.</p></div></div>
    {universes.length > 0 && <div className="panel book-panel"><Field label="Активная вселенная"><select value={activeUniverseId} onChange={event => onSelect(event.target.value)}>{universes.map(item => <option key={item.id} value={item.id}>{item.kind === "canon" ? "Канон" : "Альтернатива"} · {item.name}</option>)}</select></Field><p className="form-hint">Материалы без явной привязки считаются частью канона. При переключении альтернативы они не копируются в неё.</p></div>}
    <div className="panel book-panel">
      <div className="panel-heading"><div><h3>Основной канон</h3><p>Главная версия событий этой истории</p></div></div>
      {canon ? <div className="book-list-row"><span className="book-note-icon"><BookOpen size={16}/></span><span><b>{canon.name}</b><small>{canon.description || "Описание не добавлено"} · версия {canon.version}</small></span>{activeUniverseId === canon.id && <span className="status-pill">Активна</span>}</div> : <p className="book-empty">Канон ещё не создан. Создай его, прежде чем добавлять альтернативы.</p>}
    </div>
    <div className="panel book-panel">
      <div className="panel-heading"><div><h3>Альтернативные версии</h3><p>{alternates.length} {alternates.length === 1 ? "альтернатива" : "альтернатив"}</p></div></div>
      {alternates.map(item => <div className="book-list-row" key={item.id}><span className="book-note-icon"><GitBranch size={16}/></span><span><b>{item.name}</b><small>{item.description || "Описание не добавлено"} · версия {item.version}</small></span>{activeUniverseId === item.id && <span className="status-pill">Активна</span>}</div>)}
      {!alternates.length && <p className="book-empty">Альтернатив пока нет.</p>}
    </div>
    <div className="panel book-panel">
      <div className="panel-heading"><div><h3>Сравнение и целостность версий</h3><p>Сводка наследуемых, локальных и переопределённых материалов для каждой вселенной.</p></div></div>
      {stats.map(stat => {
        const universe = universes.find(item => item.id === stat.universeId);
        const rows = [{ label: "Персонажи", value: stat.characters }, { label: "Энциклопедия", value: stat.entities }, { label: "Связи", value: stat.relations }, { label: "Сцены", value: stat.scenes }, { label: "Хронология", value: stat.events }];
        return <div className="universe-comparison" key={stat.universeId}>
          <div className="section-title-row"><div><b>{universe?.kind === "canon" ? "Канон" : "Альтернатива"} · {universe?.name}</b><p>{stat.total} материалов в этой версии</p></div>{activeUniverseId === stat.universeId && <span className="status-pill">Активна</span>}</div>
          <div className="universe-comparison-grid">{rows.map(row => <div className="universe-comparison-row" key={row.label}><b>{row.label}</b><span>{row.value.total} всего</span><small>{row.value.inherited} унаследовано · {row.value.overrides} локальных версий · {row.value.localOnly} только здесь</small></div>)}</div>
          {stat.broken > 0 ? <p className="form-error">Найдено {stat.broken} версий без исходного канонического материала. Они требуют ручной проверки; данные не изменены.</p> : <p className="form-hint">Ссылки на исходные канонические материалы целостны.</p>}
        </div>;
      })}
      {!stats.length && <p className="book-empty">Создай канон, чтобы увидеть сводку версий.</p>}
    </div>
    <div className="panel book-panel">
      <div className="panel-heading"><div><h3>Подробные различия</h3><p>Поля локальных версий, которые отличаются от текущего канона. Просмотр ничего не изменяет.</p></div><span className="status-pill">{differences.length} различий</span></div>
      {differences.length ? differences.map((difference, index) => {
        const universe = universes.find(item => item.id === difference.universeId);
        const selectionKey = difference.universeId + ":" + difference.overrideId;
        const selected = selectedFields[selectionKey] ?? [];
        return <details className="universe-diff-item" key={selectionKey + difference.category + index}>
          <summary><b>{difference.title}</b><span>{difference.category} · {universe?.name ?? "Альтернатива"} · {difference.fields.length} отличий</span></summary>
          <div className="universe-diff-fields">{difference.fields.map(field => <div className="universe-diff-field" key={field.name}>
            <label className="universe-diff-select"><input type="checkbox" checked={selected.includes(field.name)} onChange={event => setSelectedFields(previous => ({ ...previous, [selectionKey]: event.target.checked ? [...(previous[selectionKey] ?? []), field.name] : (previous[selectionKey] ?? []).filter(item => item !== field.name) }))}/><b>{field.name}</b></label><div><small>Канон</small><p>{field.before}</p></div><div><small>Альтернатива</small><p>{field.after}</p></div>
          </div>)}</div>
          <div className="section-actions"><button className="secondary-button" disabled={!selected.length} onClick={() => { if (window.confirm("Заменить выбранные поля альтернативы значениями из канона? Текущие значения этих полей будут перезаписаны.")) { onSyncFields(difference.universeId, difference.category, difference.overrideId, selected); setSelectedFields(previous => ({ ...previous, [selectionKey]: [] })); } }}>Синхронизировать из канона ({selected.length})</button><button className="secondary-button" disabled={!selected.length} onClick={() => { if (window.confirm("Перенести выбранные поля из альтернативы в канон? Текущие значения канона будут заменены. Перед переносом сохранится контрольная точка.")) { onPromoteFields(difference.universeId, difference.category, difference.overrideId, selected); setSelectedFields(previous => ({ ...previous, [selectionKey]: [] })); } }}>Перенести в канон ({selected.length})</button></div>
        </details>;
      }) : <p className="book-empty">Пока нет локальных переопределений с отличиями от канона.</p>}
    </div>
    <div className="panel book-panel">
      <div className="panel-heading"><div><h3>Новая версия</h3><p>Сначала создай канон, затем — сколько угодно альтернатив.</p></div></div>
      <Field label="Название версии"><input value={name} onChange={event => setName(event.target.value)} placeholder={canon ? "Например, Что если героиня не вернулась?" : "Основной канон"}/></Field>
      <Field label="Описание"><textarea value={description} onChange={event => setDescription(event.target.value)} rows={3} placeholder="Чем эта версия отличается?"/></Field>
      <div className="form-actions">
        {!canon && <button className="primary-button" type="button" disabled={!name.trim()} onClick={() => submit("canon")}>Создать канон</button>}
        {canon && <button className="primary-button" type="button" disabled={!name.trim()} onClick={() => submit("alternate")}>Создать альтернативу</button>}
      </div>
    </div>
    {canon && <div className="panel book-panel">
      <div className="panel-heading"><div><h3>Создать новый канон из альтернатив</h3><p>Старый канон сохранится как отдельная версия. Источники применяются в порядке выбора; последняя выбранная альтернатива имеет приоритет при конфликте.</p></div></div>
      {alternates.filter(item => !item.name.includes("· прежний канон")).map(item => <label className="universe-source-option" key={item.id}><input type="checkbox" checked={selectedSources.includes(item.id)} onChange={event => setSelectedSources(current => event.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))}/><span><b>{item.name}</b><small>{item.description || "Без описания"}</small></span>{selectedSources.includes(item.id) && <em>Приоритет {selectedSources.indexOf(item.id)+1}</em>}</label>)}
      <Field label="Название нового канона"><input value={mergedName} onChange={event => setMergedName(event.target.value)} placeholder="Например, Канон после объединения"/></Field>
      <Field label="Описание"><textarea rows={2} value={mergedDescription} onChange={event => setMergedDescription(event.target.value)} placeholder="Что вошло в новую версию?"/></Field>
      <p className={mergeConflictCount ? "form-error" : "form-hint"}>{mergeConflictCount ? `Предпросмотр: найдено ${mergeConflictCount} конфликтующих полей. Для них применится приоритет источников в указанном порядке.` : "Предпросмотр: конфликтующих значений среди выбранных источников не обнаружено."}</p>
      <p className="form-hint">Копируются персонажи, материалы мира, связи, сцены и события. Идентификаторы ссылок переназначаются, исходные вселенные остаются сохранены.</p>
      <div className="form-actions"><button className="primary-button" disabled={!mergedName.trim() || !selectedSources.length} onClick={() => { onCreateMergedCanon(mergedName, mergedDescription, selectedSources); setMergedName(""); setMergedDescription(""); setSelectedSources([]); }}>Создать новый канон из {selectedSources.length} альтернатив</button></div>
    </div>}
  </section>;
}

function RelationsPanel({ relations, characters, entities, onNewRelation, onEditRelation }: {
  relations: Relation[]; characters: Character[]; entities: KnowledgeEntity[];
  onNewRelation: () => void; onEditRelation: (relation: Relation) => void;
}) {
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [tagFilter, setTagFilter] = useState("");
  const [asOfDate, setAsOfDate] = useState("");
  const endpoints = [...characters.map(item => ({ id: item.id, label: item.name })), ...entities.map(item => ({ id: item.id, label: item.title }))];
  const filtered = relations.filter(relation =>
    (typeFilter === "all" || relation.type === typeFilter) &&
    (statusFilter === "all" || (relation.status ?? "active") === statusFilter) &&
    (!tagFilter.trim() || (relation.tags ?? []).some(tag => tag.toLowerCase().includes(tagFilter.trim().toLowerCase()))) &&
    (!asOfDate || ((!relation.validFrom || relation.validFrom <= asOfDate) && (!relation.validUntil || relation.validUntil >= asOfDate)))
  );
  const types = Array.from(new Set(relations.map(item => item.type))).sort((a,b) => a.localeCompare(b, "ru"));
  return <section className="book-tab-content">
    <div className="section-title-row"><div><h2>Связи мира</h2><p>Связи персонажей и любых объектов мира с дополнительными свойствами и фильтрами.</p></div><button className="primary-button" onClick={onNewRelation}><Plus size={15}/> Новая связь</button></div>
    {relations.length > 0 && <div className="relation-filters">
      <Field label="Тип связи"><select value={typeFilter} onChange={event => setTypeFilter(event.target.value)}><option value="all">Все типы</option>{types.map(type => <option key={type} value={type}>{type}</option>)}</select></Field>
      <Field label="Состояние"><select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="all">Любое состояние</option><option value="active">Действует</option><option value="strained">Напряжённая</option><option value="ended">Прекратилась</option></select></Field>
      <Field label="Поиск по тегу"><input value={tagFilter} onChange={event => setTagFilter(event.target.value)} placeholder="Например, тайна"/></Field>
      <Field label="Связи, действовавшие на дату"><input type="date" value={asOfDate} onChange={event => setAsOfDate(event.target.value)}/></Field>
    </div>}
    {filtered.length ? <div className="relation-list">{filtered.map(relation => {
      const from = endpoints.find(item => item.id === relation.fromEntityId);
      const to = endpoints.find(item => item.id === relation.toEntityId);
      const status = relation.status ?? "active";
      return <button className="relation-card" key={relation.id} onClick={() => onEditRelation(relation)}>
        <span className="relation-endpoint">{from?.label ?? "Неизвестный объект"}</span>
        <span className="relation-middle"><b>{relation.type}</b><small>{relation.direction === "undirected" ? "взаимная связь" : "направленная связь"}</small><small>{status === "strained" ? "Напряжённая" : status === "ended" ? "Прекратилась" : "Действует"} · сила {relation.strength ?? 3}/5</small></span>
        <span className="relation-arrow">{relation.direction === "undirected" ? "↔" : "→"}</span>
        <span className="relation-endpoint">{to?.label ?? "Неизвестный объект"}</span>
        {relation.hidden && <span className="relation-description">Скрыта в этой альтернативе</span>}
        {(relation.validFrom || relation.validUntil) && <span className="relation-description">Период: {relation.validFrom || "начало неизвестно"} — {relation.validUntil || "по настоящее время"}</span>}
        {relation.description && <span className="relation-description">{relation.description}</span>}
        {(relation.tags ?? []).length > 0 && <span className="relation-description">Теги: {(relation.tags ?? []).join(", ")}</span>}
      </button>;
    })}</div> : <EmptyState title={relations.length ? "Нет связей по выбранным фильтрам" : "Связей пока нет"} text={relations.length ? "Измени фильтры, чтобы увидеть другие связи." : "Создай первую связь между персонажами или объектами мира."}/>}
  </section>;
}

function RelationshipMap({ storyId, characters, entities, relations, layout, onSaveLayout }: {
  storyId: string; characters: Character[]; entities: KnowledgeEntity[]; relations: Relation[];
  layout?: RelationshipMapLayout; onSaveLayout: (layout: RelationshipMapLayout) => void;
}) {
  const endpoints = useMemo(() => [
    ...characters.map(item => ({ id: item.id, label: item.name, kind: "Персонаж" })),
    ...entities.map(item => ({ id: item.id, label: item.title, kind: WORLD_ENTITY_TYPES.find(type => type.id === item.typeId)?.label ?? "Материал мира" }))
  ], [characters, entities]);
  const endpointById = useMemo(() => new Map<string, (typeof endpoints)[number]>(endpoints.map(item => [item.id, item] as const)), [endpoints]);
  const [typeFilter, setTypeFilter] = useState("all");
  const [selectedRelationId, setSelectedRelationId] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const filteredRelations = useMemo(() => relations.filter(item =>
    (typeFilter === "all" || item.type === typeFilter) &&
    endpointById.has(item.fromEntityId) && endpointById.has(item.toEntityId)
  ), [relations, typeFilter, endpointById]);
  const connectedIds = useMemo(() => Array.from(new Set(filteredRelations.flatMap(item => [item.fromEntityId, item.toEntityId]))), [filteredRelations]);
  const nodes = connectedIds.map(id => endpointById.get(id)!).filter(Boolean);
  const defaultPositions = useMemo(() => {
    const centerX = 400, centerY = 220, radiusX = nodes.length > 7 ? 285 : 245, radiusY = nodes.length > 7 ? 165 : 145;
    return new Map<string, { x: number; y: number }>(nodes.map((node, index) => {
      const angle = nodes.length === 1 ? -Math.PI / 2 : (Math.PI * 2 * index / nodes.length) - Math.PI / 2;
      return [node.id, { x: centerX + Math.cos(angle) * radiusX, y: centerY + Math.sin(angle) * radiusY }] as const;
    }));
  }, [connectedIds.join("|")]);
  const [nodePositions, setNodePositions] = useState<Record<string, { x: number; y: number }>>(layout?.positions ?? {});
  useEffect(() => { setNodePositions(layout?.positions ?? {}); setZoom(layout?.zoom ?? 1); }, [storyId, layout?.updatedAt]);
  const [zoom, setZoom] = useState(layout?.zoom ?? 1);
  const [draggingNodeId, setDraggingNodeId] = useState<string | null>(null);
  const positions = useMemo(() => new Map(nodes.map(node => [node.id, nodePositions[node.id] ?? defaultPositions.get(node.id)!] as const)), [nodes, defaultPositions, nodePositions]);
  const moveNodeToPointer = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingNodeId) return;
    const svgPoint = event.currentTarget.createSVGPoint();
    svgPoint.x = event.clientX;
    svgPoint.y = event.clientY;
    const screenMatrix = event.currentTarget.getScreenCTM();
    if (!screenMatrix) return;
    const localPoint = svgPoint.matrixTransform(screenMatrix.inverse());
    const x = 400 + (localPoint.x - 400) / zoom;
    const y = 220 + (localPoint.y - 220) / zoom;
    setNodePositions(current => ({ ...current, [draggingNodeId]: { x: Math.max(38, Math.min(762, x)), y: Math.max(38, Math.min(402, y)) } }));
  };
  const startNodeDrag = (event: React.PointerEvent<SVGGElement>, nodeId: string) => {
    event.preventDefault();
    event.stopPropagation();
    setSelectedNodeId(nodeId);
    setSelectedRelationId(null);
    setDraggingNodeId(nodeId);
    event.currentTarget.ownerSVGElement?.setPointerCapture(event.pointerId);
  };
  const selectedRelation = filteredRelations.find(item => item.id === selectedRelationId) ?? null;
  const selectedNode = endpointById.get(selectedNodeId ?? "") ?? null;
  const relationTypes = Array.from(new Set(relations.map(item => item.type).filter(Boolean))).sort((a,b) => a.localeCompare(b, "ru"));
  return <section className="book-tab-content relationship-map-section">
    <div className="section-title-row"><div><h2>Карта отношений</h2><p>Визуальная схема связей между персонажами и элементами мира.</p></div><span className="map-counter">{filteredRelations.length} связей · {nodes.length} узлов</span></div>
    {relations.length === 0 ? <EmptyState title="Пока нечего отображать" text="Добавь связи в разделе «Связи» — они автоматически появятся на карте."/> : <>
      <div className="map-toolbar"><label>Показывать связи<select value={typeFilter} onChange={event => { setTypeFilter(event.target.value); setSelectedRelationId(null); }}><option value="all">Все типы</option>{relationTypes.map(type => <option key={type} value={type}>{type}</option>)}</select></label><div className="map-controls"><span>Масштаб</span><button type="button" onClick={() => setZoom(value => Math.max(0.7, Number((value - 0.1).toFixed(1))))} aria-label="Уменьшить масштаб">−</button><input type="range" min="0.7" max="1.8" step="0.1" value={zoom} onChange={event => setZoom(Number(event.target.value))} aria-label="Масштаб карты"/><button type="button" onClick={() => setZoom(value => Math.min(1.8, Number((value + 0.1).toFixed(1))))} aria-label="Увеличить масштаб">+</button><button type="button" className="map-save-button" onClick={() => onSaveLayout({ storyId, positions: nodePositions, zoom, updatedAt: new Date().toISOString() })}>Сохранить раскладку</button><button type="button" className="map-reset-button" onClick={() => { setZoom(1); setNodePositions({}); onSaveLayout({ storyId, positions: {}, zoom: 1, updatedAt: new Date().toISOString() }); }} title="Вернуть исходную раскладку">Сбросить</button></div><span>Перетаскивай узлы мышью или пальцем. Нажми на узел или связь для подробностей.</span></div>
      {filteredRelations.length === 0 ? <EmptyState title="Нет связей этого типа" text="Выбери другой тип в фильтре или верни отображение всех связей."/> : <>
        <div className="relationship-canvas">
          <svg viewBox="0 0 800 440" role="img" aria-label="Граф отношений персонажей и объектов мира" onPointerMove={moveNodeToPointer} onPointerUp={event => { setDraggingNodeId(null); if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={() => setDraggingNodeId(null)}>
            <defs><marker id="relation-arrowhead" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0,0 L0,6 L7,3 z" fill="#aa91df"/></marker></defs>
            <g transform={`translate(400 220) scale(${zoom}) translate(-400 -220)`}>
            {filteredRelations.map(relation => {
              const from = positions.get(relation.fromEntityId), to = positions.get(relation.toEntityId);
              if (!from || !to) return null;
              const midpoint = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
              return <g key={relation.id} className={selectedRelationId === relation.id ? "map-edge selected" : "map-edge"} onClick={() => { setSelectedRelationId(relation.id); setSelectedNodeId(null); }} role="button" tabIndex={0} aria-label={`${relation.type}: ${endpointById.get(relation.fromEntityId)?.label} — ${endpointById.get(relation.toEntityId)?.label}`} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedRelationId(relation.id); setSelectedNodeId(null); } }}>
                <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} markerEnd={relation.direction === "undirected" ? undefined : "url(#relation-arrowhead)"}/>
                <rect x={midpoint.x - 54} y={midpoint.y - 12} width="108" height="24" rx="8"/>
                <text x={midpoint.x} y={midpoint.y + 4} textAnchor="middle">{relation.type.length > 18 ? relation.type.slice(0, 17) + "…" : relation.type}</text>
              </g>;
            })}
            {nodes.map(node => {
              const point = positions.get(node.id)!;
              return <g key={node.id} className={selectedNodeId === node.id ? "map-node selected" : "map-node"} onPointerDown={event => startNodeDrag(event, node.id)} onClick={() => { if (!draggingNodeId) { setSelectedNodeId(node.id); setSelectedRelationId(null); } }} role="button" tabIndex={0} aria-label={node.label} onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedNodeId(node.id); setSelectedRelationId(null); } }}>
                <circle cx={point.x} cy={point.y} r="31"/>
                <text x={point.x} y={point.y + 4} textAnchor="middle">{node.label.slice(0, 2).toUpperCase()}</text>
                <text className="map-node-label" x={point.x} y={point.y + 48} textAnchor="middle">{node.label.length > 22 ? node.label.slice(0, 21) + "…" : node.label}</text>
              </g>;
            })}
            </g>
          </svg>
        </div>
        <div className="map-inspector">
          {selectedRelation ? <><div><small>ВЫБРАННАЯ СВЯЗЬ</small><h3>{endpointById.get(selectedRelation.fromEntityId)?.label} {selectedRelation.direction === "undirected" ? "↔" : "→"} {endpointById.get(selectedRelation.toEntityId)?.label}</h3><b>{selectedRelation.type}</b><p>{selectedRelation.description || "Описание этой связи пока не добавлено."}</p></div><span>{selectedRelation.visibility === "reader" ? "Можно показывать читателю" : "Только автор"}</span></>
          : selectedNode ? <><div><small>{selectedNode.kind.toUpperCase()}</small><h3>{selectedNode.label}</h3><p>Связей на карте: {filteredRelations.filter(item => item.fromEntityId === selectedNode.id || item.toEntityId === selectedNode.id).length}</p></div><button className="text-button" onClick={() => setSelectedNodeId(null)}>Снять выделение</button></>
          : <p>Выбери узел или линию на карте, чтобы увидеть подробности.</p>}
        </div>
        <div className="map-relation-list">{filteredRelations.map(relation => <button key={relation.id} className={selectedRelationId === relation.id ? "active" : ""} onClick={() => { setSelectedRelationId(relation.id); setSelectedNodeId(null); }}><span>{endpointById.get(relation.fromEntityId)?.label} {relation.direction === "undirected" ? "↔" : "→"} {endpointById.get(relation.toEntityId)?.label}</span><b>{relation.type}</b></button>)}</div>
      </>}
    </>}
  </section>;
}

function Characters({ characters, stories, onNew, onEdit, onSaveLayout }: { characters: Character[]; stories: Story[]; onNew: () => void; onEdit: (c: Character) => void; onSaveLayout: (character: Character, layout: { order: string[]; hidden: string[] }) => void }) {
  return <><PageHeading eyebrow="БАЗА ПЕРСОНАЖЕЙ" title="Персонажи" description="Создавай многогранных героев, раскрывай их мотивы и связывай с историями." action={<button className="primary-button" onClick={onNew}><Plus size={16}/> Новый персонаж</button>}/>
    {characters.length ? <div className="character-grid">{characters.map((character,index)=><CharacterCard key={character.id} character={character} index={index} onOpen={()=>onEdit(character)} onSaveLayout={layout=>onSaveLayout(character,layout)}/>)}</div> : <EmptyState title="Пока нет персонажей" text="Добавь первого героя и начни собирать его биографию, характер и секреты."/>}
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
function SettingsPage({ data, onExport, onRestore, onReset }: { data: StudioData; onExport: () => void; onRestore: (data: StudioData) => void; onReset: () => void }) {
  const [preview, setPreview] = useState<StudioData | null>(null);
  const [fileName, setFileName] = useState("");
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);

  async function inspectBackup(file: File) {
    setReading(true);
    setPreview(null);
    setError("");
    setFileName(file.name);
    try {
      const text = await file.text();
      const parsed = parseBackup(JSON.parse(text));
      setPreview(parsed);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Не удалось прочитать резервную копию.");
    } finally {
      setReading(false);
    }
  }

  function restoreBackup() {
    if (!preview) return;
    const confirmed = window.confirm("Восстановить эту резервную копию? Текущее рабочее пространство будет заменено на всех синхронизированных устройствах.");
    if (!confirmed) return;
    onRestore(preview);
    setPreview(null);
    setFileName("");
    setError("");
  }

  const counts = preview ? [
    ["Книги", preview.stories.length],
    ["Персонажи", preview.characters.length],
    ["Сцены", preview.scenes?.length ?? 0],
    ["Материалы мира", preview.entities?.length ?? 0],
    ["Заметки", preview.notes.length],
    ["Чаты ИИ", preview.chats.length]
  ] : [];

  return <><PageHeading eyebrow="ПАРАМЕТРЫ СТУДИИ" title="Настройки" description="Управление данными и рабочим пространством."/>
    <div className="settings-list">
      <div className="settings-row"><div><b>Резервная копия</b><p>Экспортируй всю мастерскую или восстанови её из JSON. Перед заменой данных можно проверить содержимое копии.</p></div><div className="settings-actions"><button className="secondary-button" onClick={onExport}>Экспортировать данные</button><label className="secondary-button import-button">{reading ? "Проверяем файл…" : "Выбрать JSON"}<input type="file" accept="application/json,.json" disabled={reading} onChange={event => { const file=event.target.files?.[0]; if(file) void inspectBackup(file); event.currentTarget.value=""; }}/></label></div></div>
      {error && <div className="settings-row"><div><b>Не удалось проверить копию</b><p role="alert">{error}</p></div><button className="secondary-button" onClick={() => setError("")}>Закрыть</button></div>}
      {preview && <div className="settings-row backup-preview"><div><b>Проверенная копия: {fileName}</b><p>Версия схемы: {preview.schemaVersion ?? "старая"} · Размер файла: {(new Blob([JSON.stringify(preview)]).size / 1024).toFixed(1)} КБ</p><p>{counts.map(([label, count]) => label + ": " + count).join(" · ")}</p><p>Восстановление заменит текущие данные и отправит новую версию в облако после сохранения.</p></div><div className="settings-actions"><button className="secondary-button danger-button" onClick={restoreBackup}>Восстановить копию</button><button className="secondary-button" onClick={() => {setPreview(null);setFileName("");}}>Отмена</button></div></div>}
      <div className="settings-row"><div><b>Демонстрационные данные</b><p>Вернуть начальный пример Story Studio.</p></div><button className="secondary-button danger-button" onClick={onReset}>Сбросить данные</button></div>
      <div className="settings-row"><div><b>Хранение</b><p>Основная копия хранится в IndexedDB этого браузера. При входе в аккаунт мастерская синхронизируется с личным облачным пространством Supabase.</p></div><span className="local-badge">Локально + облако</span></div>
    </div>
  </>;
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><div className={title.toLocaleLowerCase().includes("персонаж") ? "modal modal-character" : "modal"}><div className="modal-header"><h2>{title}</h2><button className="icon-button" onClick={onClose}><X size={18}/></button></div>{children}</div></div>;
}


async function compressImageFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Выбери файл изображения.");
  if (file.size > 20 * 1024 * 1024) throw new Error("Размер исходного изображения не должен превышать 20 МБ.");
  const source = await new Promise<HTMLImageElement>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Не удалось прочитать изображение."));
    reader.onload = () => {
      const image = new window.Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Файл изображения повреждён или не поддерживается."));
      image.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
  const scale = Math.min(1, 1400 / Math.max(source.naturalWidth, source.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(source.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Не удалось обработать изображение.");
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.82);
}

function ImageField({ label, value, onChange, shape = "wide", hint }: { label: string; value: string; onChange: (value: string) => void; shape?: "cover" | "avatar" | "wide"; hint?: string }) {
  const [error, setError] = useState("");
  return <div className="image-field">
    <span className="image-field-label">{label}</span>
    <div className={`image-field-content image-field-${shape}`}>
      <div className="image-field-preview" style={value ? { backgroundImage: `url(${value})` } : undefined}>{!value && <Image size={24}/>}</div>
      <div className="image-field-actions">
        <label className="secondary-button image-upload-button"><Plus size={14}/>{value ? "Заменить" : "Загрузить"}<input type="file" accept="image/*" onChange={async event => { const file = event.target.files?.[0]; if (!file) return; setError(""); try { onChange(await compressImageFile(file)); } catch (reason) { setError(reason instanceof Error ? reason.message : "Не удалось загрузить изображение."); } finally { event.currentTarget.value = ""; } }}/></label>
        {value && <button type="button" className="text-button danger-button" onClick={() => onChange("")}>Удалить</button>}
        {hint && <small>{hint}</small>}
        {error && <small className="image-field-error">{error}</small>}
      </div>
    </div>
  </div>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="form-field"><span>{label}</span>{children}</label>;
}



function CalendarForm({ initial, storyId, onSave, onCancel, onDelete }: {
  initial: CalendarDefinition; storyId: string;
  onSave: (value: Omit<CalendarDefinition, "id">) => void; onCancel: () => void; onDelete?: () => void;
}) {
  const [name, setName] = useState(initial.name);
  const [months, setMonths] = useState(initial.monthNames.join(", "));
  const [lengths, setLengths] = useState(initial.monthLengths.join(", "));
  const [dayNames, setDayNames] = useState((initial.dayNames ?? []).join(", "));
  const [hasYearZero, setHasYearZero] = useState(Boolean(initial.hasYearZero));
  const [leapEvery, setLeapEvery] = useState(String(initial.rules?.leapYear?.every ?? ""));
  const [leapMonth, setLeapMonth] = useState(String(initial.rules?.leapYear?.month ?? 1));
  const [leapExtraDays, setLeapExtraDays] = useState(String(initial.rules?.leapYear?.extraDays ?? 1));
  const [epochDescription, setEpochDescription] = useState(initial.epochDescription ?? "");
  const [epochOffsetDays, setEpochOffsetDays] = useState(String(initial.epochOffsetDays ?? 0));
  const [error, setError] = useState("");
  return <form className="form-body timeline-event-form" onSubmit={event => {
    event.preventDefault();
    const monthNames = months.split(",").map(item => item.trim()).filter(Boolean);
    const monthLengths = lengths.split(",").map(item => Number(item.trim()));
    if (!name.trim() || !monthNames.length || monthNames.length !== monthLengths.length || monthLengths.some(value => !Number.isInteger(value) || value < 1 || value > 999)) {
      setError("Укажи название, одинаковое количество названий месяцев и положительные длины месяцев.");
      return;
    }
    const parsedDayNames = dayNames.split(",").map(item => item.trim()).filter(Boolean);
    const parsedEpochOffset = Number(epochOffsetDays);
    if (!Number.isSafeInteger(parsedEpochOffset)) { setError("Смещение общей временной оси должно быть целым безопасным числом дней."); return; }
    const every = leapEvery.trim() ? Number(leapEvery) : null;
    const month = Number(leapMonth);
    const extraDays = Number(leapExtraDays);
    if (every !== null && (!Number.isInteger(every) || every < 2 || !Number.isInteger(month) || month < 1 || month > monthLengths.length || !Number.isInteger(extraDays) || extraDays < 1 || extraDays > 999)) {
      setError("Для високосного правила укажи период от 2 лет, существующий месяц и положительное количество дополнительных дней.");
      return;
    }
    const rules = every === null ? undefined : { leapYear: { every, month, extraDays } };
    onSave({ storyId, name: name.trim(), monthNames, monthLengths, dayNames: parsedDayNames, hasYearZero, epochDescription, epochOffsetDays: parsedEpochOffset, rules });
  }}>
    <Field label="Название календаря"><input value={name} onChange={event => setName(event.target.value)} placeholder="Например, Имперское летоисчисление" required/></Field>
    <Field label="Названия месяцев (через запятую)"><textarea rows={3} value={months} onChange={event => setMonths(event.target.value)}/></Field>
    <Field label="Длительность месяцев в днях (через запятую)"><input value={lengths} onChange={event => setLengths(event.target.value)} placeholder="30, 30, 30, 30"/></Field>
    <Field label="Названия дней недели (через запятую)"><input value={dayNames} onChange={event => setDayNames(event.target.value)} placeholder="Первый день, Второй день, Третий день"/></Field>
    <div className="form-section-heading"><h3>Високосные годы</h3><p>Необязательно: добавляй дни по регулярному циклу.</p></div>
    <Field label="Период високосного цикла в годах (пусто — без правила)"><input type="number" min="2" step="1" value={leapEvery} onChange={event => setLeapEvery(event.target.value)} placeholder="Например, 4"/></Field>
    {leapEvery.trim() && <>
      <Field label="Номер месяца, в который добавляются дни"><input type="number" min="1" max={lengths.split(",").filter(item => item.trim()).length || 1} step="1" value={leapMonth} onChange={event => setLeapMonth(event.target.value)}/></Field>
      <Field label="Сколько дней добавить"><input type="number" min="1" max="999" step="1" value={leapExtraDays} onChange={event => setLeapExtraDays(event.target.value)}/></Field>
      <p className="character-form-intro">Первый год календаря считается високосным; затем високосный год повторяется через заданное число лет. Дополнительные дни добавляются в выбранный месяц.</p>
    </>}
    <Field label="Смещение начала календаря от общей временной точки (в днях)"><input type="number" step="1" value={epochOffsetDays} onChange={event => setEpochOffsetDays(event.target.value)}/></Field>
    <p className="character-form-intro">Календари с одинаковой общей временной точкой можно сопоставлять и сортировать в одной хронологии. Ноль означает, что первый день первого года совпадает с общей точкой.</p>
    <Field label="Начало летоисчисления / эпоха"><textarea rows={2} value={epochDescription} onChange={event => setEpochDescription(event.target.value)} placeholder="Например, годы считаются от основания столицы."/></Field>
    <label className="plot-ending-toggle"><input type="checkbox" checked={hasYearZero} onChange={event => setHasYearZero(event.target.checked)}/> В календаре существует нулевой год</label>
    {error && <p className="form-error">{error}</p>}
    <p className="character-form-intro">День недели рассчитывается от первого дня первого года: он считается первым днём заданного списка.</p>
    <div className="form-actions">{onDelete && <button type="button" className="secondary-button danger-button" onClick={onDelete}><Trash2 size={14}/> Удалить календарь</button>}<button type="button" className="secondary-button" onClick={onCancel}>Отмена</button><button className="primary-button"><Save size={15}/> Сохранить календарь</button></div>
  </form>;
}

function TimelineEventForm({ initial, storyId, activeUniverseId, canonUniverseId, activeUniverseName, calendars, participants, onSave, onCancel, onDelete }: {
  initial: TimelineEvent; storyId: string; activeUniverseId: string; canonUniverseId: string; activeUniverseName: string; calendars: CalendarDefinition[];
  participants: Array<{ id: string; label: string; kind: string }>;
  onSave: (value: Omit<TimelineEvent, "id">) => void; onCancel: () => void; onDelete?: () => void;
}) {
  const [title, setTitle] = useState(initial.title);
  const [description, setDescription] = useState(initial.description ?? "");
  const [datePrecision, setDatePrecision] = useState<NonNullable<TimelineEvent["datePrecision"]>>(initial.datePrecision ?? "exact");
  const [dateValue, setDateValue] = useState(initial.dateValue ?? "");
  const [endDateValue, setEndDateValue] = useState(initial.endDateValue ?? "");
  const [participantEntityIds, setParticipantEntityIds] = useState<string[]>(initial.participantEntityIds ?? []);
  const [locationEntityId, setLocationEntityId] = useState(initial.locationEntityId ?? "");
  const [calendarId, setCalendarId] = useState(initial.calendarId ?? "");
  const [customYear, setCustomYear] = useState(String(initial.calendarDate?.year ?? 1));
  const [customMonth, setCustomMonth] = useState(String(initial.calendarDate?.month ?? 1));
  const [customDay, setCustomDay] = useState(String(initial.calendarDate?.day ?? 1));
  const [customEndYear, setCustomEndYear] = useState(String(initial.endCalendarDate?.year ?? initial.calendarDate?.year ?? 1));
  const [customEndMonth, setCustomEndMonth] = useState(String(initial.endCalendarDate?.month ?? initial.calendarDate?.month ?? 1));
  const [customEndDay, setCustomEndDay] = useState(String(initial.endCalendarDate?.day ?? initial.calendarDate?.day ?? 1));
  const [dateError, setDateError] = useState("");
  const isAlternate = Boolean(activeUniverseId && activeUniverseId !== canonUniverseId);
  const canChooseScope = isAlternate && (!initial.id || initial.universeId === canonUniverseId || !initial.universeId);
  const [scope, setScope] = useState<"shared" | "alternate">(isAlternate && initial.universeId === activeUniverseId ? "alternate" : "shared");
  const selectedCalendar = calendars.find(item => item.id === calendarId);
  function toggleParticipant(id: string) {
    setParticipantEntityIds(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id]);
  }
  return <form className="form-body timeline-event-form" onSubmit={event => {
    event.preventDefault();
    if (!title.trim()) return;
    if (selectedCalendar && datePrecision !== "unknown") {
      const start = { year: Number(customYear), month: Number(customMonth), day: Number(customDay) };
      const end = { year: Number(customEndYear), month: Number(customEndMonth), day: Number(customEndDay) };
      const startOrdinal = calendarDateOrdinal(selectedCalendar, start);
      const endOrdinal = datePrecision === "range" ? calendarDateOrdinal(selectedCalendar, end) : null;
      if (startOrdinal === null || (datePrecision === "range" && endOrdinal === null)) { setDateError("Проверь год, месяц и день: дата должна существовать в выбранном календаре."); return; }
      if (datePrecision === "range" && endOrdinal !== null && endOrdinal < startOrdinal) { setDateError("Конец периода не может быть раньше его начала."); return; }
      onSave({ storyId, universeId: isAlternate && scope === "alternate" ? activeUniverseId : (canonUniverseId || undefined), baseEventId: isAlternate && scope === "alternate" && initial.id && (initial.universeId === canonUniverseId || !initial.universeId) ? initial.id : initial.baseEventId, title: title.trim(), description, calendarId, calendarDate: start, endCalendarDate: datePrecision === "range" ? end : undefined, datePrecision, dateValue: undefined, endDateValue: undefined, participantEntityIds, locationEntityId: locationEntityId || undefined });
      return;
    }
    if (datePrecision === "range" && dateValue && endDateValue && endDateValue < dateValue) return;
    onSave({ storyId, universeId: isAlternate && scope === "alternate" ? activeUniverseId : (canonUniverseId || undefined), baseEventId: isAlternate && scope === "alternate" && initial.id && (initial.universeId === canonUniverseId || !initial.universeId) ? initial.id : initial.baseEventId, title: title.trim(), description, calendarId: calendarId || undefined, calendarDate: undefined, endCalendarDate: undefined, datePrecision, dateValue: datePrecision === "unknown" ? undefined : dateValue || undefined, endDateValue: datePrecision === "range" ? endDateValue || undefined : undefined, participantEntityIds, locationEntityId: locationEntityId || undefined });
  }}>
    {canChooseScope && <Field label="Где использовать событие"><select value={scope} onChange={event => setScope(event.target.value as "shared" | "alternate")}><option value="shared">Общее — канон и все альтернативы</option><option value="alternate">Только эта альтернатива — {activeUniverseName}</option></select></Field>}
    {!canChooseScope && isAlternate && initial.baseEventId && <p className="form-hint">Это отдельная версия события для альтернативы «{activeUniverseName}». Каноническое событие не изменяется.</p>}
    <Field label="Название события"><input value={title} onChange={event => setTitle(event.target.value)} placeholder="Например, коронация наследника" required/></Field>
    <Field label="Описание"><textarea rows={3} value={description} onChange={event => setDescription(event.target.value)} placeholder="Что произошло и почему это важно для истории?"/></Field>
    <Field label="Календарь"><select value={calendarId} onChange={event => { setCalendarId(event.target.value); setDateError(""); }}><option value="">Стандартный календарь</option>{calendars.map(calendar => <option key={calendar.id} value={calendar.id}>{calendar.name}</option>)}</select></Field>
    <Field label="Точность даты"><select value={datePrecision} onChange={event => setDatePrecision(event.target.value as NonNullable<TimelineEvent["datePrecision"]>)}><option value="exact">Точная дата</option><option value="approximate">Примерная дата</option><option value="range">Период</option><option value="unknown">Неизвестна</option></select></Field>
    {datePrecision !== "unknown" && (selectedCalendar ? <div className="timeline-date-fields custom-calendar-date-fields">
      <div className="custom-date-group"><b>{datePrecision === "approximate" ? "Примерная дата" : "Дата события"}</b><Field label="Год"><input type="number" step="1" value={customYear} onChange={event => setCustomYear(event.target.value)}/></Field><Field label="Месяц"><select value={customMonth} onChange={event => setCustomMonth(event.target.value)}>{selectedCalendar.monthNames.map((month, index) => <option key={index} value={index + 1}>{index + 1}. {month}</option>)}</select></Field><Field label="День"><input type="number" min="1" max={selectedCalendar.monthLengths[Number(customMonth) - 1] ?? 999} step="1" value={customDay} onChange={event => setCustomDay(event.target.value)}/></Field></div>
      {datePrecision === "range" && <div className="custom-date-group"><b>Конец периода</b><Field label="Год"><input type="number" step="1" value={customEndYear} onChange={event => setCustomEndYear(event.target.value)}/></Field><Field label="Месяц"><select value={customEndMonth} onChange={event => setCustomEndMonth(event.target.value)}>{selectedCalendar.monthNames.map((month, index) => <option key={index} value={index + 1}>{index + 1}. {month}</option>)}</select></Field><Field label="День"><input type="number" min="1" max={selectedCalendar.monthLengths[Number(customEndMonth) - 1] ?? 999} step="1" value={customEndDay} onChange={event => setCustomEndDay(event.target.value)}/></Field></div>}
      <p className="character-form-intro">В году {selectedCalendar.monthLengths.reduce((sum, days) => sum + days, 0)} дней. {selectedCalendar.hasYearZero ? "Нулевой год разрешён." : "Нулевого года нет: после −1 идёт 1."}</p>
    </div> : <div className="timeline-date-fields"><Field label={datePrecision === "approximate" ? "Примерная дата" : "Дата"}><input type="date" value={dateValue} onChange={event => setDateValue(event.target.value)} /></Field>{datePrecision === "range" && <Field label="По дату"><input type="date" value={endDateValue} min={dateValue || undefined} onChange={event => setEndDateValue(event.target.value)}/></Field>}</div>)}{dateError && <p className="form-error">{dateError}</p>}
    <div className="timeline-participants"><b>Участники события</b>{participants.length ? <div>{participants.map(item => <label key={item.id}><input type="checkbox" checked={participantEntityIds.includes(item.id)} onChange={() => toggleParticipant(item.id)}/><span>{item.label}</span><small>{item.kind}</small></label>)}</div> : <p>Сначала добавь персонажей или материалы мира, чтобы связать их с событием.</p>}</div>
    <Field label="Место события"><select value={locationEntityId} onChange={event => setLocationEntityId(event.target.value)}><option value="">Не указано</option>{participants.map(item => <option key={item.id} value={item.id}>{item.label} · {item.kind}</option>)}</select></Field>
    <div className="form-actions">{onDelete && <button type="button" className="secondary-button danger-button" onClick={onDelete}><Trash2 size={14}/> Удалить событие</button>}<button type="button" className="secondary-button" onClick={onCancel}>Отмена</button><button className="primary-button"><Save size={15}/> Сохранить событие</button></div>
  </form>;
}

function RelationForm({ initial, storyId, activeUniverseId, canonUniverseId, activeUniverseName, endpoints, onSave, onCancel, onDelete }: {
  initial: Relation; storyId: string; activeUniverseId: string; canonUniverseId: string; activeUniverseName: string; endpoints: Array<{ id: string; label: string }>;
  onSave: (value: Omit<Relation, "id">) => void; onCancel: () => void; onDelete?: () => void;
}) {
  const isAlternateUniverse = Boolean(activeUniverseId && activeUniverseId !== canonUniverseId);
  const [scope, setScope] = useState<"shared" | "local">(() => initial.baseRelationId ? "local" : isAlternateUniverse && initial.universeId !== activeUniverseId ? "shared" : isAlternateUniverse ? "local" : "shared");
  const [hidden, setHidden] = useState(Boolean(initial.hidden));
  const [fromEntityId, setFromEntityId] = useState(initial.fromEntityId);
  const [toEntityId, setToEntityId] = useState(initial.toEntityId);
  const [type, setType] = useState(initial.type || "Знакомы");
  const [direction, setDirection] = useState<Relation["direction"]>(initial.direction ?? "directed");
  const [description, setDescription] = useState(initial.description ?? "");
  const [visibility, setVisibility] = useState<Relation["visibility"]>(initial.visibility ?? "author");
  const [status, setStatus] = useState<NonNullable<Relation["status"]>>(initial.status ?? "active");
  const [strength, setStrength] = useState(initial.strength ?? 3);
  const [tags, setTags] = useState((initial.tags ?? []).join(", "));
  const [notes, setNotes] = useState(initial.notes ?? "");
  const [validFrom, setValidFrom] = useState(initial.validFrom ?? "");
  const [validUntil, setValidUntil] = useState(initial.validUntil ?? "");
  const presetTypes = ["Родственники", "Друзья", "Влюблены", "Враги", "Союзники", "Учитель и ученик", "Работают вместе", "Принадлежит организации", "Находится в локации", "Владеет предметом", "Знакомы"];
  const [customType, setCustomType] = useState(presetTypes.includes(initial.type) ? "" : initial.type);
  const chosenType = presetTypes.includes(type) ? type : "custom";
  return <form className="form-body relation-form" onSubmit={event => {
    event.preventDefault();
    if (!fromEntityId || !toEntityId || fromEntityId === toEntityId) return;
    if (validFrom && validUntil && validUntil < validFrom) return;
    const relationType = chosenType === "custom" ? customType.trim() : type;
    if (!relationType) return;
    onSave({ storyId, universeId: isAlternateUniverse && scope === "local" ? activeUniverseId : (canonUniverseId || undefined), baseRelationId: isAlternateUniverse && scope === "local" ? (initial.baseRelationId ?? (initial.id && initial.universeId !== activeUniverseId ? initial.id : undefined)) : undefined, hidden: isAlternateUniverse && scope === "local" ? hidden : false, fromEntityId, toEntityId, type: relationType, direction, description, visibility, status, strength, tags: tags.split(",").map(tag => tag.trim()).filter(Boolean), notes, validFrom: validFrom || undefined, validUntil: validUntil || undefined });
  }}>
    {isAlternateUniverse && <Field label="Где существует связь"><select value={scope} onChange={event => setScope(event.target.value as "shared" | "local")}><option value="shared">Общая — канон и все альтернативы</option><option value="local">Только эта альтернатива: {activeUniverseName}</option></select><small className="field-hint">{scope === "shared" ? "Изменения будут видны во всех вселенных." : "Можно изменить или скрыть связь только в этой альтернативе."}</small></Field>}
    {isAlternateUniverse && scope === "local" && (initial.baseRelationId || (initial.id && initial.universeId !== activeUniverseId)) && <label className="checkbox-field"><input type="checkbox" checked={hidden} onChange={event => setHidden(event.target.checked)}/> Скрыть эту связь в текущей альтернативе</label>}
    <Field label="От кого / от чего"><select value={fromEntityId} onChange={event => setFromEntityId(event.target.value)} required><option value="">Выбери персонажа или объект</option>{endpoints.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></Field>
    <Field label="К кому / к чему"><select value={toEntityId} onChange={event => setToEntityId(event.target.value)} required><option value="">Выбери персонажа или объект</option>{endpoints.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></Field>
    <Field label="Тип связи"><select value={chosenType} onChange={event => { if(event.target.value !== "custom") setType(event.target.value); else setType("custom"); }}><option value="Родственники">Родственники</option><option value="Друзья">Друзья</option><option value="Влюблены">Влюблены</option><option value="Враги">Враги</option><option value="Союзники">Союзники</option><option value="Учитель и ученик">Учитель и ученик</option><option value="Работают вместе">Работают вместе</option><option value="Принадлежит организации">Принадлежит организации</option><option value="Находится в локации">Находится в локации</option><option value="Владеет предметом">Владеет предметом</option><option value="Знакомы">Знакомы</option><option value="custom">Свой тип…</option></select></Field>
    {chosenType === "custom" && <Field label="Название своей связи"><input value={customType} onChange={event => setCustomType(event.target.value)} placeholder="Например, тайно покровительствует" required/></Field>}
    <Field label="Направление"><select value={direction} onChange={event => setDirection(event.target.value as Relation["direction"])}><option value="directed">Направленная (А → Б)</option><option value="undirected">Взаимная (А ↔ Б)</option></select></Field>
    <Field label="Описание"><textarea rows={3} value={description} onChange={event => setDescription(event.target.value)} placeholder="Как проявляется эта связь? Что о ней важно знать?"/></Field>
    <Field label="Состояние связи"><select value={status} onChange={event => setStatus(event.target.value as NonNullable<Relation["status"]>)}><option value="active">Действует</option><option value="strained">Напряжённая</option><option value="ended">Прекратилась</option></select></Field>
    <Field label={`Сила связи: ${strength} из 5`}><input type="range" min="1" max="5" step="1" value={strength} onChange={event => setStrength(Number(event.target.value))}/></Field>
    <Field label="Теги (через запятую)"><input value={tags} onChange={event => setTags(event.target.value)} placeholder="например, тайна, конфликт, семья"/></Field>
    <Field label="Внутренние заметки автора"><textarea rows={3} value={notes} onChange={event => setNotes(event.target.value)} placeholder="Сюжетные детали, скрытые причины, что важно помнить автору…"/></Field>
    <div className="relation-date-fields">
      <Field label="Начало связи"><input type="date" value={validFrom} max={validUntil || undefined} onChange={event => setValidFrom(event.target.value)}/></Field>
      <Field label="Окончание связи"><input type="date" value={validUntil} min={validFrom || undefined} onChange={event => setValidUntil(event.target.value)}/></Field>
    </div>
    <p className="form-hint">Оставь дату пустой, если начало или окончание неизвестно либо связь продолжается.</p>
    <Field label="Кто может видеть"><select value={visibility} onChange={event => setVisibility(event.target.value as Relation["visibility"])}><option value="author">Только автор</option><option value="reader">Можно показывать читателю</option></select></Field>
    <div className="form-actions">{onDelete && <button type="button" className="secondary-button danger-button" onClick={onDelete}><Trash2 size={14}/> Удалить связь</button>}<button type="button" className="secondary-button" onClick={onCancel}>Отмена</button><button className="primary-button"><Save size={15}/> Сохранить</button></div>
  </form>;
}


function TextEditor({ scenes, comments, onSave, onAddComment, onSetCommentStatus }: {
  scenes: PlotScene[]; comments: TextComment[];
  onSave: (scene: PlotScene) => void;
  onAddComment: (comment: Omit<TextComment, "id" | "createdAt">) => void;
  onSetCommentStatus: (id: string, status: TextComment["status"]) => void;
}) {
  const [sceneId, setSceneId] = useState("");
  const [fullscreen, setFullscreen] = useState(false);
  const selected = scenes.find(item => item.id === sceneId) ?? scenes[0] ?? null;
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [format, setFormat] = useState<PlotScene["format"]>("prose");
  const [dirty, setDirty] = useState(false);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [selection, setSelection] = useState({ start: 0, end: 0, text: "" });
  const [commentText, setCommentText] = useState("");
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  useEffect(() => { if (!sceneId && scenes[0]) setSceneId(scenes[0].id); }, [sceneId, scenes]);
  useEffect(() => {
    if (!selected) return;
    setTitle(selected.title); setBody(selected.body); setFormat(selected.format); setDirty(false);
  }, [selected?.id, selected?.updatedAt]);
  useEffect(() => {
    if (!dirty || !selected) return;
    const timer = window.setTimeout(() => {
      onSave({ ...selected, title: title.trim() || selected.title, body, format });
      setDirty(false);
    }, 900);
    return () => window.clearTimeout(timer);
  }, [dirty, title, body, format, selected?.id]);
  const wordCount = body.trim() ? body.trim().split(/\s+/).length : 0;
  const sceneComments = selected ? comments.filter(item => item.sceneId === selected.id) : [];
  const roots = sceneComments.filter(item => !item.parentId);
  const insertText = (before: string, after = "") => {
    const start = selection.start, end = selection.end, chosen = body.slice(start, end);
    setBody(body.slice(0, start) + before + chosen + after + body.slice(end)); setDirty(true);
  };
  const replaceAll = () => { if (findText) { setBody(current => current.split(findText).join(replaceText)); setDirty(true); } };
  return <section className={fullscreen ? "book-tab-content text-editor is-fullscreen" : "book-tab-content text-editor"}>
    <div className="section-title-row"><div><h2>Текстовый редактор</h2><p>Работа со сценами книги. Изменения автоматически сохраняются после короткой паузы.</p></div><div className="section-actions"><span className={dirty ? "editor-save-state pending" : "editor-save-state"}>{dirty ? "Сохранение…" : "Все изменения сохранены"}</span><button className="secondary-button" onClick={() => setFullscreen(value => !value)}>{fullscreen ? "Выйти из полного экрана" : "На весь экран"}</button></div></div>
    {!scenes.length ? <EmptyState title="Пока нечего редактировать" text="Создай первую сцену в разделе «Сюжет», и она появится здесь."/> : <>
      <div className="editor-toolbar">
        <Field label="Сцена"><select value={selected?.id ?? ""} onChange={event => { setSceneId(event.target.value); setDirty(false); }}>{scenes.slice().sort((a,b) => a.order-b.order).map(item => <option key={item.id} value={item.id}>{item.chapter ? item.chapter + " · " : ""}{item.title}</option>)}</select></Field>
        <Field label="Формат"><select value={format} onChange={event => { setFormat(event.target.value as PlotScene["format"]); setDirty(true); }}><option value="prose">Проза</option><option value="script">Сценарий</option><option value="interactive">Интерактивный текст</option></select></Field>
        <Field label="Название сцены"><input value={title} onChange={event => { setTitle(event.target.value); setDirty(true); }} onBlur={() => { if (dirty && selected) { onSave({ ...selected, title: title.trim() || selected.title, body, format }); setDirty(false); } }}/></Field>
      </div>
      <div className="editor-toolbar editor-tools">
        <button type="button" onClick={() => insertText("**","**")}>Жирный</button><button type="button" onClick={() => insertText("*","*")}>Курсив</button><button type="button" onClick={() => insertText("\n— ","")}>Реплика</button><button type="button" onClick={() => insertText("# ","")}>Заголовок</button><button type="button" onClick={() => insertText("\n- ","")}>Список</button>
        <Field label="Найти"><input value={findText} onChange={event => setFindText(event.target.value)} placeholder="Фрагмент текста"/></Field>
        <Field label="Заменить на"><input value={replaceText} onChange={event => setReplaceText(event.target.value)} placeholder="Новый текст"/></Field>
        <button type="button" className="secondary-button" disabled={!findText} onClick={replaceAll}>Заменить всё</button>
      </div>
      <textarea className="story-textarea" value={body} onChange={event => { setBody(event.target.value); setDirty(true); }} onBlur={() => { if (dirty && selected) { onSave({ ...selected, title: title.trim() || selected.title, body, format }); setDirty(false); } }} onSelect={event => { const target = event.currentTarget; setSelection({ start: target.selectionStart, end: target.selectionEnd, text: body.slice(target.selectionStart, target.selectionEnd) }); }} placeholder="Начни писать сцену…"/>
      <div className="editor-metrics"><span>{wordCount.toLocaleString("ru-RU")} слов</span><span>{body.length.toLocaleString("ru-RU")} символов</span><span>{selected?.chapter || "Глава не указана"}</span></div>
      <div className="editor-comments panel book-panel">
        <div className="panel-heading"><div><h3>Комментарии к сцене</h3><p>{sceneComments.length} комментариев. Можно привязать замечание к выделенному фрагменту.</p></div></div>
        {selection.text.trim() && <p className="editor-selection">Выделено: «{selection.text.slice(0,140)}»</p>}
        <Field label="Новый комментарий"><textarea rows={2} value={commentText} onChange={event => setCommentText(event.target.value)} placeholder="Замечание, вопрос или предложение правки…"/></Field>
        <button className="secondary-button" disabled={!commentText.trim() || !selected} onClick={() => { onAddComment({ storyId: selected!.storyId, sceneId: selected!.id, anchorText: selection.text || undefined, startOffset: selection.start, endOffset: selection.end, body: commentText.trim(), status: "open", visibility: "private" }); setCommentText(""); }}>Добавить комментарий</button>
        {roots.map(comment => <div className="editor-comment" key={comment.id}>
          <div><b>{comment.body}</b><small>{comment.anchorText ? "Фрагмент: " + comment.anchorText : "К сцене целиком"} · {new Date(comment.createdAt).toLocaleString("ru-RU")}</small></div>
          <span className={"comment-status " + comment.status}>{comment.status === "open" ? "Открыт" : comment.status === "resolved" ? "Решён" : "Отклонён"}</span>
          <div className="section-actions"><button className="text-button" onClick={() => setReplyTo(replyTo === comment.id ? null : comment.id)}>Ответить</button>{comment.status === "open" && <button className="text-button" onClick={() => onSetCommentStatus(comment.id, "resolved")}>Решить</button>}{comment.status !== "rejected" && <button className="text-button" onClick={() => onSetCommentStatus(comment.id, "rejected")}>Отклонить</button>}</div>
          {sceneComments.filter(reply => reply.parentId === comment.id).map(reply => <div className="editor-comment-reply" key={reply.id}>{reply.body}</div>)}
          {replyTo === comment.id && <div className="editor-reply-form"><textarea rows={2} value={replyText} onChange={event => setReplyText(event.target.value)} placeholder="Ответить в цепочке…"/><button className="secondary-button" disabled={!replyText.trim()} onClick={() => { onAddComment({ storyId: selected!.storyId, sceneId: selected!.id, parentId: comment.id, body: replyText.trim(), status: "open", visibility: "private" }); setReplyText(""); setReplyTo(null); }}>Отправить ответ</button></div>}
        </div>)}
      </div>
    </>}
  </section>;
}

function RevisionHistory({ revisions, auditLog, onRestore }: { revisions: MaterialRevision[]; auditLog: AuditEntry[]; onRestore: (revision: MaterialRevision) => void }) {
  const [filter, setFilter] = useState("all");
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const visible = revisions.slice().sort((a,b) => b.createdAt.localeCompare(a.createdAt)).filter(item => filter === "all" || item.collection === filter || (filter === "checkpoints" && item.checkpoint));
  const labels: Record<string,string> = { characters: "Персонаж", entities: "Энциклопедия", relations: "Связь", scenes: "Сцена", timelineEvents: "Хронология" };
  const compared = compareIds.map(id => revisions.find(item => item.id === id)).filter((item): item is MaterialRevision => Boolean(item));
  const comparisonFields = compared.length === 2 ? Array.from(new Set([...Object.keys(compared[0].snapshot), ...Object.keys(compared[1].snapshot)])).filter(key => JSON.stringify(compared[0].snapshot[key]) !== JSON.stringify(compared[1].snapshot[key])) : [];
  return <section className="book-tab-content">
    <div className="section-title-row"><div><h2>История изменений</h2><p>Снимки предыдущих версий материалов и контрольные точки важных операций.</p></div><span className="status-pill">{revisions.length} записей</span></div>
    <Field label="Фильтр"><select value={filter} onChange={event => setFilter(event.target.value)}><option value="all">Все материалы</option><option value="scenes">Сцены</option><option value="characters">Персонажи</option><option value="entities">Энциклопедия</option><option value="relations">Связи</option><option value="timelineEvents">Хронология</option><option value="checkpoints">Контрольные точки</option></select></Field>
    {compared.length === 2 && <div className="panel book-panel"><h3>Сравнение двух версий</h3><p className="form-hint">{compared[0].title} ↔ {compared[1].title}</p>{comparisonFields.length ? comparisonFields.map(key => <div className="revision-diff-row" key={key}><b>{key}</b><div><small>Версия 1</small><p>{JSON.stringify(compared[0].snapshot[key] ?? "—")}</p></div><div><small>Версия 2</small><p>{JSON.stringify(compared[1].snapshot[key] ?? "—")}</p></div></div>) : <p className="form-hint">Различий между выбранными снимками нет.</p>}</div>}
    {visible.length ? <div className="revision-list">{visible.map(item => <article className="revision-card" key={item.id}><div><small>{item.checkpoint ? "КОНТРОЛЬНАЯ ТОЧКА" : labels[item.collection] || item.collection} · {new Date(item.createdAt).toLocaleString("ru-RU")}</small><h3>{item.title}</h3><p>{item.reason || "Сохранённая версия материала"}</p></div><div className="section-actions">{!item.checkpoint && <label className="revision-compare"><input type="checkbox" checked={compareIds.includes(item.id)} disabled={!compareIds.includes(item.id) && (compareIds.length >= 2 || (compareIds.length === 1 && (() => { const first = revisions.find(revision => revision.id === compareIds[0]); return Boolean(first && (first.recordId !== item.recordId || first.collection !== item.collection)); })()))} onChange={event => setCompareIds(current => event.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))}/> Сравнить</label>}{!item.checkpoint && <button className="secondary-button" onClick={() => onRestore(item)}>Восстановить</button>}</div></article>)}</div> : <EmptyState title="История пока пуста" text="Предыдущие версии появятся после первых изменений материалов."/>}
    {auditLog.length > 0 && <div className="panel book-panel"><div className="panel-heading"><div><h3>Журнал важных действий</h3><p>Переносы между вселенными и восстановление версий.</p></div></div>{auditLog.slice().sort((a,b) => b.createdAt.localeCompare(a.createdAt)).slice(0,30).map(item => <div className="revision-audit-row" key={item.id}><b>{item.summary}</b><small>{new Date(item.createdAt).toLocaleString("ru-RU")}</small></div>)}</div>}
  </section>;
}

function PlotEditor({ stories, scenes, choices, selectedStoryId, onStoryChange, onNewScene, onEditScene, onDeleteScene, onNewChoice, onEditChoice, variables, onSaveVariables }: {
  stories: Story[]; scenes: PlotScene[]; choices: PlotChoice[]; selectedStoryId: string | null;
  onStoryChange: (id: string) => void; onNewScene: () => void; onEditScene: (scene: PlotScene) => void;
  onDeleteScene: (id: string) => void; onNewChoice: (sceneId: string) => void; onEditChoice: (sceneId: string, choice: PlotChoice) => void;
  variables: PlotVariable[]; onSaveVariables: (variables: PlotVariable[]) => void;
}) {
  const story = stories.find(item => item.id === selectedStoryId) ?? stories[0];
  const storyScenes = scenes.filter(item => item.storyId === story?.id && item.status !== "archived").sort((a,b) => a.order-b.order);
  const grouped = storyScenes.reduce<Record<string, PlotScene[]>>((result, scene) => { const key = scene.chapter?.trim() || "Без названия главы"; (result[key] ??= []).push(scene); return result; }, {});
  const sceneNames = new Map(storyScenes.map(scene => [scene.id, scene.title]));
  const [variableLabel,setVariableLabel] = useState("");
  const [variableKey,setVariableKey] = useState("");
  const [variableType,setVariableType] = useState<PlotVariable["valueType"]>("number");
  const [variableInitial,setVariableInitial] = useState("0");
  const [editingVariableId,setEditingVariableId] = useState<string|null>(null);
  const [testSceneId,setTestSceneId] = useState<string|null>(null);
  const [testState,setTestState] = useState<Record<string,unknown>>({});
  const [testLog,setTestLog] = useState<string[]>([]);
  function startTest(){if(!story||!storyScenes.length)return;setTestSceneId(storyScenes[0].id);setTestState(Object.fromEntries(variables.map(v=>[v.key,v.initialValue])));setTestLog(["Прогон начат с начальными значениями переменных."]);}
  function testCondition(condition: PlotChoice["conditions"][number]){if(!("path" in condition))return false;const key=condition.path.replace(/^variables\\./,"");const actual=testState[key];const expected=condition.value as any;switch(condition.op){case "eq":return actual===expected;case "neq":return actual!==expected;case "gt":return Number(actual)>Number(expected);case "gte":return Number(actual)>=Number(expected);case "lt":return Number(actual)<Number(expected);case "lte":return Number(actual)<=Number(expected);case "exists":return actual!==undefined&&actual!==null&&actual!=="";case "contains":return String(actual??"").includes(String(expected??""));default:return false;}}
  function runTestChoice(choice:PlotChoice){const next={...testState};for(const effect of choice.effects){const current=next[effect.variable];switch(effect.operation){case "set":next[effect.variable]=effect.value;break;case "add":next[effect.variable]=Number(current??0)+Number(effect.value);break;case "subtract":next[effect.variable]=Number(current??0)-Number(effect.value);break;case "toggle":next[effect.variable]=!Boolean(current);break;case "append":next[effect.variable]=String(current??"")+String(effect.value);break;case "remove":next[effect.variable]=String(current??"").replace(String(effect.value),"");break;}}setTestState(next);const destination=storyScenes.find(scene=>scene.id===choice.targetSceneId);setTestLog(log=>[...log, "Выбор: "+choice.label, ...choice.effects.map(effect=>effect.variable+" → "+String(next[effect.variable]))]);setTestSceneId(destination?.id??"__ended__");}
  const testScene=storyScenes.find(scene=>scene.id===testSceneId);
  const testChoices=testScene?choices.filter(choice=>choice.sceneId===testScene.id&&choice.conditions.every(testCondition)):[];
  function resetVariableForm(){setVariableLabel("");setVariableKey("");setVariableType("number");setVariableInitial("0");setEditingVariableId(null);}
  function submitVariable(event: React.FormEvent){event.preventDefault();const key=variableKey.trim().replace(/\s+/g,"_").toLowerCase();if(!variableLabel.trim()||!key||!story)return;if(variables.some(v=>v.key===key&&v.id!==editingVariableId)){alert("Переменная с таким ключом уже существует.");return;}const value=variableType==="number"?Number(variableInitial||0):variableType==="boolean"?variableInitial==="true":variableInitial;const next=editingVariableId?variables.map(v=>v.id===editingVariableId?{...v,label:variableLabel.trim(),key,valueType:variableType,initialValue:value}:v):[...variables,{id:uid(),storyId:story.id,label:variableLabel.trim(),key,valueType:variableType,initialValue:value}];onSaveVariables(next);resetVariableForm();}
  return <section className="plot-editor">
    <PageHeading eyebrow="СТРУКТУРА ИСТОРИИ" title="Сюжетный редактор" description="Собирай историю из глав и сцен, задавай переменные, условия выборов и последствия." action={story && <button className="primary-button" onClick={onNewScene}><Plus size={15}/> Новая сцена</button>}/>
    {stories.length === 0 ? <EmptyState title="Сначала создай историю" text="Сюжетные сцены должны принадлежать конкретной книге."/> : <>
      <div className="plot-toolbar"><label>История<select value={story?.id ?? ""} onChange={event => onStoryChange(event.target.value)}>{stories.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><span>{storyScenes.length} сцен · {new Set(storyScenes.map(item => item.chapter).filter(Boolean)).size} глав · {storyScenes.filter(item => item.isEnding).length} концовок</span></div>
      <section className="plot-variables">
        <div className="plot-choice-heading"><div><b>Переменные истории</b><p>Состояние, которое меняется после выборов читателя.</p></div><span>{variables.length} переменных</span></div>
        {variables.map(variable=><div className="plot-variable-row" key={variable.id}><span><strong>{variable.label}</strong><small>{variable.key} · {variable.valueType==="number"?"Число":variable.valueType==="boolean"?"Да / нет":"Текст"} · старт: {String(variable.initialValue)}</small></span><button type="button" className="text-button" onClick={()=>{setEditingVariableId(variable.id);setVariableLabel(variable.label);setVariableKey(variable.key);setVariableType(variable.valueType);setVariableInitial(String(variable.initialValue));}}>Изменить</button><button type="button" className="text-button danger-button" onClick={()=>{if(confirm("Удалить переменную? Условия и последствия, использующие её, перестанут работать."))onSaveVariables(variables.filter(v=>v.id!==variable.id));}}>Удалить</button></div>)}
        <form className="plot-variable-form" onSubmit={submitVariable}>
          <Field label="Название"><input value={variableLabel} onChange={e=>setVariableLabel(e.target.value)} placeholder="Например, Доверие принца" required/></Field>
          <Field label="Ключ"><input value={variableKey} disabled={Boolean(editingVariableId)} onChange={e=>setVariableKey(e.target.value)} placeholder="prince_trust" required/></Field>
          <Field label="Тип"><select value={variableType} disabled={Boolean(editingVariableId)} onChange={e=>{const next=e.target.value as PlotVariable["valueType"];setVariableType(next);setVariableInitial(next==="number"?"0":next==="boolean"?"false":"");}}><option value="number">Число</option><option value="text">Текст</option><option value="boolean">Да / нет</option></select></Field>
          <Field label="Начальное значение">{variableType==="boolean"?<select value={variableInitial} onChange={e=>setVariableInitial(e.target.value)}><option value="false">Нет</option><option value="true">Да</option></select>:<input type={variableType==="number"?"number":"text"} value={variableInitial} onChange={e=>setVariableInitial(e.target.value)} required/>}</Field>
          <div className="form-actions"><button type="button" className="secondary-button" onClick={resetVariableForm}>Сбросить</button><button className="primary-button"><Save size={14}/>{editingVariableId?"Сохранить переменную":"Добавить переменную"}</button></div>
        </form>
      </section>
      <section className="plot-test-panel">
        <div className="plot-choice-heading"><div><b>Тестовый прогон</b><p>Проверь условия и последствия, не меняя саму историю.</p></div><button type="button" className="secondary-button" disabled={!storyScenes.length} onClick={startTest}>Начать заново</button></div>
        {testSceneId===null?<p className="form-hint">Запусти прогон: переменные получат начальные значения, а ты сможешь проходить сцены и проверять ветвления.</p>:testScene?<div className="plot-test-current"><small>ТЕКУЩАЯ СЦЕНА</small><h3>{testScene.title}</h3><p>{testScene.body||"У этой сцены пока нет текста."}</p><b>Доступные выборы</b>{testChoices.length?testChoices.map(choice=><button type="button" className="plot-test-choice" key={choice.id} onClick={()=>runTestChoice(choice)}>{choice.label}<span>→ {storyScenes.find(scene=>scene.id===choice.targetSceneId)?.title??"Завершить ветку"}</span></button>):<p className="form-hint">Нет доступных выборов. Возможно, условия не выполнены или сцена завершена.</p>}</div>:<div className="plot-test-current"><b>Ветка завершена</b><p>Нет следующей сцены для выбранного перехода.</p></div>}
        {testSceneId!==null&&<div className="plot-test-state"><b>Текущее состояние</b>{variables.map(variable=><span key={variable.id}>{variable.label}: <strong>{String(testState[variable.key]??"—")}</strong></span>)}</div>}
        {testLog.length>0&&<details className="plot-test-log"><summary>История прогона ({testLog.length})</summary>{testLog.map((line,index)=><p key={index}>{line}</p>)}</details>}
      </section>
      {storyScenes.length === 0 ? <EmptyState title="Сюжет пока пуст" text="Добавь первую сцену. Затем можно будет связать её с другими сценами через выборы."/> :
        Object.entries(grouped).map(([chapter, chapterScenes]) => <section className="plot-chapter" key={chapter}>
          <div className="plot-chapter-heading"><h2>{chapter}</h2><span>{chapterScenes.length} сцен</span></div>
          <div className="plot-scene-list">{chapterScenes.map((scene,index) => {
            const sceneChoices = choices.filter(choice => choice.sceneId === scene.id);
            return <article className="plot-scene-card" key={scene.id}>
              <button className="plot-scene-main" onClick={() => onEditScene(scene)}><span className="plot-scene-number">{index+1}</span><span className="plot-scene-copy"><strong>{scene.title}</strong><small>{scene.format === "prose" ? "Проза" : scene.format === "script" ? "Сценарий" : "Интерактивная сцена"} · {scene.status === "ready" ? "Готово" : "Черновик"}</small><span>{scene.body || "Текст сцены пока не добавлен."}</span></span>{scene.isEnding && <em>Концовка</em>}</button>
              <div className="plot-choice-area"><div className="plot-choice-heading"><b>Выборы и переходы</b><button className="text-button" onClick={() => onNewChoice(scene.id)}><Plus size={14}/> Добавить выбор</button></div>
                {sceneChoices.length ? sceneChoices.map(choice => <button className="plot-choice-row" key={choice.id} onClick={() => onEditChoice(scene.id, choice)}><span>{choice.label}</span><small>→ {choice.targetSceneId ? sceneNames.get(choice.targetSceneId) ?? "Сцена из другой истории" : "Переход не задан"} · {choice.conditions.length} усл. · {choice.effects.length} послед.</small></button>) : <p className="plot-choice-empty">Пока нет выборов. Добавь вариант действия читателя и укажи следующую сцену.</p>}
              </div>
            </article>;
          })}</div>
        </section>)
      }
    </>}
  </section>;
}

function PlotChoiceForm({ initial, scenes, variables, onSave, onCancel }: {
  initial: PlotChoice; scenes: PlotScene[]; variables: PlotVariable[]; onSave: (value: Omit<PlotChoice, "id">) => void; onCancel: () => void;
}) {
  const [label,setLabel]=useState(initial.label);
  const [targetSceneId,setTargetSceneId]=useState(initial.targetSceneId ?? "");
  const [conditions,setConditions]=useState<PlotChoice["conditions"]>(initial.conditions ?? []);
  const [effects,setEffects]=useState<PlotChoice["effects"]>(initial.effects ?? []);
  function addCondition(){const variable=variables[0];if(variable)setConditions(current=>[...current,{op:"eq",path:"variables."+variable.key,value:variable.valueType==="number"?0:variable.valueType==="boolean"?false:""}]);}
  function addEffect(){const variable=variables[0];if(variable)setEffects(current=>[...current,{variable:variable.key,operation:variable.valueType==="number"?"add":variable.valueType==="boolean"?"toggle":"set",value:variable.valueType==="number"?1:variable.valueType==="boolean"?true:""}]);}
  function conditionValue(value: string, variable?: PlotVariable){return variable?.valueType==="number"&&value!==""?Number(value):variable?.valueType==="boolean"?value==="true":value;}
  return <form className="form-body plot-choice-form" onSubmit={event => { event.preventDefault(); if (!label.trim()) return; onSave({ sceneId: initial.sceneId, label: label.trim(), targetSceneId: targetSceneId || undefined, conditions, effects }); }}>
    <Field label="Текст выбора"><input autoFocus value={label} onChange={event => setLabel(event.target.value)} placeholder="Например, Довериться незнакомцу" required/></Field>
    <Field label="Следующая сцена"><select value={targetSceneId} onChange={event => setTargetSceneId(event.target.value)}><option value="">Не задана (концовка или переход позже)</option>{scenes.filter(scene => scene.id !== initial.sceneId).map(scene => <option key={scene.id} value={scene.id}>{scene.chapter ? scene.chapter + " — " : ""}{scene.title}</option>)}</select></Field>
    <section className="plot-rule-editor"><div className="plot-choice-heading"><b>Условия доступности</b><button type="button" className="text-button" disabled={!variables.length} onClick={addCondition}><Plus size={14}/> Добавить условие</button></div>
      {conditions.map((condition,index)=>{const path="path" in condition?condition.path:"";const variable=variables.find(v=>"path" in condition&&condition.path==="variables."+v.key);const op="op" in condition?condition.op:"eq";return <div className="plot-rule-row" key={index}>
        <select value={variable?.key??""} onChange={e=>{const next=variables.find(v=>v.key===e.target.value);if(!next)return;setConditions(current=>current.map((item,i)=>i===index?{op:"eq",path:"variables."+next.key,value:next.valueType==="number"?0:next.valueType==="boolean"?false:""}:item));}}>{variables.map(v=><option key={v.id} value={v.key}>{v.label}</option>)}</select>
        <select value={op} onChange={e=>setConditions(current=>current.map((item,i)=>i===index?{op:e.target.value as "eq"|"neq"|"gt"|"gte"|"lt"|"lte",path,value:"value" in item?item.value:undefined}:item))}><option value="eq">равно</option><option value="neq">не равно</option><option value="gt">больше</option><option value="gte">не меньше</option><option value="lt">меньше</option><option value="lte">не больше</option></select>
        {variable?.valueType==="boolean"?<select value={String("value" in condition?condition.value:false)} onChange={e=>setConditions(current=>current.map((item,i)=>i===index&&"value" in item?{...item,value:e.target.value==="true"}:item))}><option value="false">Нет</option><option value="true">Да</option></select>:<input type={variable?.valueType==="number"?"number":"text"} value={String("value" in condition?condition.value??"": "")} onChange={e=>setConditions(current=>current.map((item,i)=>i===index&&"value" in item?{...item,value:conditionValue(e.target.value,variable)}:item))}/>}
        <button type="button" className="text-button danger-button" onClick={()=>setConditions(current=>current.filter((_,i)=>i!==index))}>Удалить</button>
      </div>;})}
      {conditions.length===0&&<p className="form-hint">Без условий выбор доступен всегда. Несколько условий должны выполняться одновременно.</p>}
    </section>
    <section className="plot-rule-editor"><div className="plot-choice-heading"><b>Последствия выбора</b><button type="button" className="text-button" disabled={!variables.length} onClick={addEffect}><Plus size={14}/> Добавить последствие</button></div>
      {effects.map((effect,index)=>{const variable=variables.find(v=>v.key===effect.variable);return <div className="plot-rule-row" key={index}>
        <select value={effect.variable} onChange={e=>{const next=variables.find(v=>v.key===e.target.value);if(next)setEffects(current=>current.map((item,i)=>i===index?{variable:next.key,operation:next.valueType==="number"?"add":next.valueType==="boolean"?"toggle":"set",value:next.valueType==="number"?1:next.valueType==="boolean"?true:""}:item));}}>{variables.map(v=><option key={v.id} value={v.key}>{v.label}</option>)}</select>
        <select value={effect.operation} onChange={e=>setEffects(current=>current.map((item,i)=>i===index?{...item,operation:e.target.value as PlotChoice["effects"][number]["operation"]}:item))}>{(variable?.valueType==="number"?["set","add","subtract"]:variable?.valueType==="boolean"?["set","toggle"]:["set","append","remove"]).map(op=><option key={op} value={op}>{op==="set"?"установить":op==="add"?"прибавить":op==="subtract"?"вычесть":op==="toggle"?"переключить":op==="append"?"добавить текст":"убрать текст"}</option>)}</select>
        {effect.operation!=="toggle"&&(variable?.valueType==="boolean"?<select value={String(effect.value)} onChange={e=>setEffects(current=>current.map((item,i)=>i===index?{...item,value:e.target.value==="true"}:item))}><option value="false">Нет</option><option value="true">Да</option></select>:<input type={variable?.valueType==="number"?"number":"text"} value={String(effect.value)} onChange={e=>setEffects(current=>current.map((item,i)=>i===index?{...item,value:variable?.valueType==="number"?Number(e.target.value):e.target.value}:item))} placeholder="Значение"/>)}
        <button type="button" className="text-button danger-button" onClick={()=>setEffects(current=>current.filter((_,i)=>i!==index))}>Удалить</button>
      </div>;})}
      {effects.length===0&&<p className="form-hint">Здесь задаются изменения состояния после выбора читателя.</p>}
    </section>
    <p className="form-hint">Условия работают по начальным значениям переменных и связываются логикой «И». Полный игровой прогон с сохранением состояния добавим в тестировании интерактивной истории.</p>
    <div className="form-actions"><button type="button" className="secondary-button" onClick={onCancel}>Отмена</button><button className="primary-button"><Save size={15}/> Сохранить выбор</button></div>
  </form>;
}

function PlotSceneForm({ initial, storyId, activeUniverseId, canonUniverseId, activeUniverseName, onSave, onCancel, onDelete }: {
  initial: PlotScene; storyId: string; activeUniverseId: string; canonUniverseId: string; activeUniverseName: string;
  onSave: (value: Omit<PlotScene, "id" | "createdAt" | "updatedAt">) => void;
  onCancel: () => void; onDelete?: () => void;
}) {
  const [title, setTitle] = useState(initial.title);
  const [body, setBody] = useState(initial.body);
  const [format, setFormat] = useState<PlotScene["format"]>(initial.format);
  const [status, setStatus] = useState<PlotScene["status"]>(initial.status);
  const [tags, setTags] = useState(initial.tags.join(", "));
  const [chapter, setChapter] = useState(initial.chapter ?? "");
  const [isEnding, setIsEnding] = useState(Boolean(initial.isEnding));
  const isAlternate = Boolean(activeUniverseId && activeUniverseId !== canonUniverseId);
  const canChooseScope = isAlternate && (!initial.id || initial.universeId === canonUniverseId || !initial.universeId);
  const [scope, setScope] = useState<"shared" | "alternate">(isAlternate && initial.universeId === activeUniverseId ? "alternate" : "shared");
  return <form className="form-body" onSubmit={event => {
    event.preventDefault();
    if (!title.trim()) return;
    onSave({ storyId, universeId: isAlternate && scope === "alternate" ? activeUniverseId : (canonUniverseId || undefined), baseSceneId: isAlternate && scope === "alternate" && initial.id && (initial.universeId === canonUniverseId || !initial.universeId) ? initial.id : initial.baseSceneId, title: title.trim(), body, format, status, order: initial.order, chapter: chapter.trim() || undefined, isEnding, tags: tags.split(",").map(tag => tag.trim()).filter(Boolean) });
  }}>
    {canChooseScope && <Field label="Где использовать сцену"><select value={scope} onChange={event => setScope(event.target.value as "shared" | "alternate")}><option value="shared">Общая — канон и все альтернативы</option><option value="alternate">Только эта альтернатива — {activeUniverseName}</option></select></Field>}
    {!canChooseScope && isAlternate && initial.baseSceneId && <p className="form-hint">Это отдельная версия сцены для альтернативы «{activeUniverseName}». Общая сцена в каноне не изменяется.</p>}
    <Field label="Название главы"><input value={chapter} onChange={event => setChapter(event.target.value)} placeholder="Например, Глава 1 — Начало"/></Field>
    <Field label="Название сцены"><input autoFocus value={title} onChange={event => setTitle(event.target.value)} placeholder="Например, Неожиданная встреча" required/></Field>
    <Field label="Формат"><select value={format} onChange={event => setFormat(event.target.value as PlotScene["format"])}><option value="prose">Проза</option><option value="script">Сценарий</option><option value="interactive">Интерактивная сцена</option></select></Field>
    <Field label="Статус"><select value={status} onChange={event => setStatus(event.target.value as PlotScene["status"])}><option value="draft">Черновик</option><option value="ready">Готово</option><option value="archived">В архиве</option></select></Field>
    <Field label="Текст сцены"><textarea rows={12} value={body} onChange={event => setBody(event.target.value)} placeholder="Начни писать сцену здесь..."/></Field>
    <Field label="Теги"><input value={tags} onChange={event => setTags(event.target.value)} placeholder="знакомство, поворот — через запятую"/></Field>
    <label className="plot-ending-toggle"><input type="checkbox" checked={isEnding} onChange={event => setIsEnding(event.target.checked)}/> Это концовка истории</label>
    <div className="form-actions">{onDelete && <button type="button" className="secondary-button danger-button" onClick={onDelete}><Trash2 size={14}/> Удалить</button>}<button type="button" className="secondary-button" onClick={onCancel}>Отмена</button><button className="primary-button"><Save size={15}/> Сохранить сцену</button></div>
  </form>;
}

function WorldEntityForm({ initial, storyId, activeUniverseId, canonUniverseId, activeUniverseName, entityTypes, fieldTemplates, onSave, onSaveTemplate, onCancel, onArchive }: {
  initial: KnowledgeEntity; storyId: string; activeUniverseId: string; canonUniverseId: string; activeUniverseName: string; entityTypes: Array<{id:string;label:string}>; fieldTemplates: EntityFieldTemplate[];
  onSave: (value: Omit<KnowledgeEntity, "id" | "createdAt" | "updatedAt">) => void;
  onSaveTemplate: (template: Omit<EntityFieldTemplate, "id">) => void;
  onCancel: () => void; onArchive?: () => void;
}) {
  const isAlternateUniverse = Boolean(activeUniverseId && activeUniverseId !== canonUniverseId);
  const [scope, setScope] = useState<"shared" | "local">(() => initial.baseEntityId ? "local" : isAlternateUniverse && initial.universeId !== activeUniverseId ? "shared" : isAlternateUniverse ? "local" : "shared");
  const [title, setTitle] = useState(initial.title);
  const [typeId, setTypeId] = useState(initial.typeId || "location");
  const [description, setDescription] = useState(typeof initial.fields.description === "string" ? initial.fields.description : "");
  const [imageDataUrl, setImageDataUrl] = useState(initial.imageDataUrl ?? "");
  const [tags, setTags] = useState(initial.tags.join(", "));
  const [customFields, setCustomFields] = useState<NonNullable<KnowledgeEntity["customFields"]>>(initial.customFields ?? []);
  const [templateName, setTemplateName] = useState("");
  const availableTemplates = fieldTemplates.filter(template => template.typeId === typeId);
  function applyTemplate(templateId: string) {
    const template = availableTemplates.find(item => item.id === templateId);
    if (!template) return;
    setCustomFields(template.fields.map(definition => {
      const existing = customFields.find(field => field.id === definition.id || field.name.toLowerCase() === definition.name.toLowerCase());
      return { ...definition, value: existing?.value ?? (definition.type === "boolean" ? false : "") };
    }));
  }
  function saveCurrentTemplate() {
    const fields = customFields.filter(field => field.name.trim()).map(({ id, name, type }) => ({ id, name: name.trim(), type }));
    if (!templateName.trim() || fields.length === 0) return;
    onSaveTemplate({ storyId, typeId, name: templateName.trim(), fields });
    setTemplateName("");
  }
  return <form className="form-body" onSubmit={event => {
    event.preventDefault();
    if (!title.trim()) return;
    onSave({ storyId, universeId: isAlternateUniverse && scope === "local" ? activeUniverseId : (canonUniverseId || undefined), baseEntityId: isAlternateUniverse && scope === "local" ? (initial.baseEntityId ?? (initial.id && initial.universeId !== activeUniverseId ? initial.id : undefined)) : undefined, typeId, title: title.trim(), imageDataUrl: imageDataUrl || undefined, fields: { ...initial.fields, description }, customFields: customFields.filter(field => field.name.trim()).map(field => ({ ...field, name: field.name.trim() })), tags: tags.split(",").map(tag => tag.trim()).filter(Boolean) });
  }}>
    <ImageField label="Иллюстрация материала" value={imageDataUrl} onChange={setImageDataUrl} shape="wide" hint="Изображение локации, предмета, организации или другого элемента мира."/>
    <Field label="Название"><input autoFocus value={title} onChange={event => setTitle(event.target.value)} placeholder="Например, Серебряный порт" required/></Field>
    {isAlternateUniverse && <Field label="Где существует материал"><select value={scope} onChange={event => setScope(event.target.value as "shared" | "local")}><option value="shared">Общий — канон и все альтернативы</option><option value="local">Только эта альтернатива: {activeUniverseName}</option></select><small className="field-hint">{scope === "shared" ? "Изменения будут видны во всех вселенных." : "Будет создана отдельная версия. Каноническая карточка останется без изменений."}</small></Field>}
    <Field label="Тип материала"><select value={typeId} onChange={event => setTypeId(event.target.value)}>{entityTypes.map(type => <option key={type.id} value={type.id}>{type.label}</option>)}</select></Field>
    <Field label="Описание"><textarea rows={5} value={description} onChange={event => setDescription(event.target.value)} placeholder="Что важно знать об этом элементе мира?"/></Field>
    <Field label="Теги"><input value={tags} onChange={event => setTags(event.target.value)} placeholder="север, столица, магия — через запятую"/></Field>
    <section className="custom-fields-editor">
      <div className="section-title-row">
        <div><h3>Дополнительные поля</h3><p>Добавь характеристики, которые нужны именно этой карточке.</p></div>
        <button type="button" className="secondary-button" onClick={() => setCustomFields(current => [...current, { id: uid(), name: "", type: "text", value: "" }])}><Plus size={14}/> Добавить поле</button>
      </div>
      {availableTemplates.length > 0 && <Field label="Применить шаблон"><select defaultValue="" onChange={event => applyTemplate(event.target.value)}><option value="">Выбрать шаблон…</option>{availableTemplates.map(template => <option key={template.id} value={template.id}>{template.name}</option>)}</select></Field>}
      {customFields.map(field => <div className="custom-field-row" key={field.id}>
        <Field label="Название поля"><input value={field.name} onChange={event => setCustomFields(current => current.map(item => item.id === field.id ? { ...item, name: event.target.value } : item))} placeholder="Например, Население"/></Field>
        <Field label="Тип данных"><select value={field.type} onChange={event => setCustomFields(current => current.map(item => item.id === field.id ? { ...item, type: event.target.value as typeof field.type, value: event.target.value === "boolean" ? false : "", options: event.target.value === "select" ? (item.options ?? []) : undefined } : item))}><option value="text">Короткий текст</option><option value="longText">Многострочный текст</option><option value="number">Число</option><option value="date">Дата</option><option value="boolean">Да / нет</option><option value="select">Выпадающий список</option></select></Field>
        {field.type === "select" && <Field label="Варианты (через запятую)"><input value={(field.options ?? []).join(", ")} onChange={event => setCustomFields(current => current.map(item => item.id === field.id ? { ...item, options: event.target.value.split(",").map(option => option.trim()).filter(Boolean) } : item))} placeholder="Например, столица, порт, деревня"/></Field>}
        <Field label="Значение">{field.type === "boolean"
          ? <label><input type="checkbox" checked={Boolean(field.value)} onChange={event => setCustomFields(current => current.map(item => item.id === field.id ? { ...item, value: event.target.checked } : item))}/> Да</label>
          : field.type === "select"
            ? <select value={String(field.value ?? "")} onChange={event => setCustomFields(current => current.map(item => item.id === field.id ? { ...item, value: event.target.value } : item))}><option value="">Выбрать…</option>{(field.options ?? []).map(option => <option key={option} value={option}>{option}</option>)}</select>
            : field.type === "longText"
              ? <textarea rows={3} value={String(field.value ?? "")} onChange={event => setCustomFields(current => current.map(item => item.id === field.id ? { ...item, value: event.target.value } : item))}/>
              : <input type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"} value={String(field.value ?? "")} onChange={event => setCustomFields(current => current.map(item => item.id === field.id ? { ...item, value: field.type === "number" && event.target.value !== "" ? Number(event.target.value) : event.target.value } : item))} />}</Field>
        <button type="button" className="text-button danger-button" onClick={() => setCustomFields(current => current.filter(item => item.id !== field.id))}>Удалить поле</button>
      </div>)}
      <div className="template-save-row">
        <Field label="Название нового шаблона"><input value={templateName} onChange={event => setTemplateName(event.target.value)} placeholder="Например, Характеристики города"/></Field>
        <button type="button" className="secondary-button" disabled={!templateName.trim() || !customFields.some(field => field.name.trim())} onClick={saveCurrentTemplate}>Сохранить как шаблон</button>
      </div>
      <p className="form-hint">Шаблоны сохраняются отдельно для этой книги и типа материала.</p>
    </section>
    <div className="form-actions">{onArchive && <button type="button" className="secondary-button danger-button" onClick={onArchive}>В архив</button>}<button type="button" className="secondary-button" onClick={onCancel}>Отмена</button><button className="primary-button"><Save size={15}/> Сохранить</button></div>
  </form>;
}
function StoryForm({ initial, onSave, onCancel, onDelete }: { initial: Story|null; onSave: (v: Omit<Story,"id"|"updatedAt">)=>void; onCancel: ()=>void; onDelete?: () => void }) {
  const [title,setTitle]=useState(initial?.title??""); const [genre,setGenre]=useState(initial?.genre??""); const [status,setStatus]=useState<Story["status"]>(initial?.status??"Идея"); const [description,setDescription]=useState(initial?.description??"");
  const [timeModel,setTimeModel]=useState<NonNullable<Story["timeModel"]> | "">(initial?.timeModel ?? "");
  const [coverImage,setCoverImage]=useState(initial?.coverImage ?? "");
  return <form onSubmit={e=>{e.preventDefault();if(title.trim())onSave({title:title.trim(),genre,status,description,timeModel:timeModel || undefined,coverImage:coverImage || undefined});}} className="form-body">
    <ImageField label="Обложка книги" value={coverImage} onChange={setCoverImage} shape="cover" hint="Загрузи изображение с устройства. Оно появится на карточке книги и в её мастерской."/>
    <Field label="Название истории"><input autoFocus value={title} onChange={e=>setTitle(e.target.value)} placeholder="Например, Вторая жизнь злодейки" required/></Field>
    <Field label="Жанр"><input value={genre} onChange={e=>setGenre(e.target.value)} placeholder="Романтическое фэнтези"/></Field>
    <Field label="Статус"><select value={status} onChange={e=>setStatus(e.target.value as Story["status"])}><option>Идея</option><option>В разработке</option><option>Завершена</option></select></Field>
    <Field label="Модель времени"><select value={timeModel} onChange={e=>setTimeModel(e.target.value as typeof timeModel)}><option value="">Не задана</option><option value="immutablePast">Прошлое неизменно</option><option value="mutableFuture">Будущее можно переписывать</option><option value="branching">Изменение прошлого создаёт ветвь</option><option value="mixed">Смешанная модель</option></select></Field>
    <p className="form-hint">Это авторское правило для хронологии. Пока оно фиксирует выбранную модель; автоматическую проверку временных парадоксов подключим отдельным этапом.</p>
    <Field label="Краткое описание"><textarea value={description} onChange={e=>setDescription(e.target.value)} rows={4} placeholder="О чём эта история?"/></Field>
    <div className="form-actions">{onDelete && <button type="button" className="secondary-button danger-button" onClick={onDelete}><Trash2 size={14}/> Удалить</button>}<button type="button" className="secondary-button" onClick={onCancel}>Отмена</button><button className="primary-button"><Save size={15}/> Сохранить</button></div>
  </form>;
}
function CharacterEditorForm({ initial, stories, templates, onSaveTemplate, activeUniverseId, canonUniverseId, activeUniverseName, onSave, onCancel, onDelete }: { initial: Character|null; stories: Story[]; templates: CharacterTemplate[]; onSaveTemplate: (template: Omit<CharacterTemplate,"id">)=>void; activeUniverseId: string; canonUniverseId: string; activeUniverseName: string; onSave: (v: Omit<Character,"id">)=>void; onCancel: ()=>void; onDelete?: () => void }) {
  const isAlternateUniverse = Boolean(activeUniverseId && activeUniverseId !== canonUniverseId);
  const [scope,setScope]=useState<"shared"|"local">(() => initial?.baseCharacterId ? "local" : isAlternateUniverse && initial?.universeId !== activeUniverseId ? "shared" : isAlternateUniverse ? "local" : "shared");
  const [name,setName]=useState(initial?.name??"");
  const [role,setRole]=useState(initial?.role??"");
  const [storyId,setStoryId]=useState(initial?.storyId??stories[0]?.id??"");
  const [traits,setTraits]=useState(initial?.traits??"");
  const [appearance,setAppearance]=useState(initial?.appearance??"");
  const [biography,setBiography]=useState(initial?.biography??initial?.notes??"");
  const [goals,setGoals]=useState(initial?.goals??"");
  const [fears,setFears]=useState(initial?.fears??"");
  const [secrets,setSecrets]=useState(initial?.secrets??"");
  const [avatarImage,setAvatarImage]=useState(initial?.avatarImage ?? "");
  const [customFields,setCustomFields]=useState<CustomEntityField[]>(() => (initial?.customFields ?? []).map(field => ({...field})));
  const [fieldLabels,setFieldLabels]=useState<Record<string,string>>(()=>({...initial?.fieldLabels}));
  const [hiddenFields,setHiddenFields]=useState<string[]>(()=>[...(initial?.hiddenStandardFields??[])]);
  const defaultOrder=["appearance","traits","biography","goals","fears","secrets"];
  const [fieldOrder,setFieldOrder]=useState<string[]>(()=>initial?.fieldOrder?.length?[...initial.fieldOrder]:defaultOrder);
  const [templateChoice,setTemplateChoice]=useState("");
  const [templateName,setTemplateName]=useState("");
  const [templateDescription,setTemplateDescription]=useState("");
  const [templateMessage,setTemplateMessage]=useState("");
  const defaultTabs=[{id:"profile",name:"Профиль"},{id:"personality",name:"Характер"},{id:"story",name:"История"}];
  const [fieldTabs,setFieldTabs]=useState(initial?.fieldTabs?.length?initial.fieldTabs:defaultTabs);
  const [activeFieldTab,setActiveFieldTab]=useState(initial?.fieldTabs?.[0]?.id??"profile");
  const [fieldTabAssignments,setFieldTabAssignments]=useState<Record<string,string>>(()=>({...{appearance:"profile",traits:"personality",goals:"personality",fears:"personality",biography:"story",secrets:"story"},...(initial?.fieldTabAssignments??{})}));
  const [newTabName,setNewTabName]=useState("");
  const standard:Record<string,{label:string;value:string;placeholder:string;set:(value:string)=>void}> = {
    appearance:{label:"Внешность",value:appearance,placeholder:"Возраст, телосложение, черты лица, одежда, особые приметы...",set:setAppearance},
    traits:{label:"Характер и личность",value:traits,placeholder:"Темперамент, привычки, сильные и слабые стороны...",set:setTraits},
    biography:{label:"Биография",value:biography,placeholder:"Прошлое персонажа и события, которые его сформировали...",set:setBiography},
    goals:{label:"Цели и мотивация",value:goals,placeholder:"Чего персонаж добивается и почему?",set:setGoals},
    fears:{label:"Страхи и уязвимости",value:fears,placeholder:"Чего он боится, что может его сломать?",set:setFears},
    secrets:{label:"Секреты",value:secrets,placeholder:"Что скрывает от других? Кто об этом знает?",set:setSecrets}
  };
  const updateCustomField=(id:string, patch:Partial<CustomEntityField>)=>setCustomFields(current=>current.map(field=>field.id===id?{...field,...patch}:field));
  const addCustomField=()=>{const id="field-"+uid();setCustomFields(current=>[...current,{id,name:"Новое поле",type:"text",value:""}]);setFieldOrder(current=>[...current,"custom:"+id]);setFieldTabAssignments(current=>({...current,["custom:"+id]:activeFieldTab}));};
  const removeStandardField=(key:string)=>{const target=standard[key];if(!target)return;target.set("");setHiddenFields(current=>current.includes(key)?current:[...current,key]);};
  const addTab=()=>{const name=newTabName.trim();if(!name)return;const id="tab-"+uid();setFieldTabs(current=>[...current,{id,name}]);setActiveFieldTab(id);setNewTabName("");};
  const renameTab=(id:string,name:string)=>setFieldTabs(current=>current.map(tab=>tab.id===id?{...tab,name}:tab));
  const removeTab=(id:string)=>{if(fieldTabs.length<=1)return;const target=fieldTabs.find(tab=>tab.id!==id)!;setFieldTabAssignments(current=>Object.fromEntries(Object.entries(current).map(([key,value])=>[key,(value===id||(!value&&id==="profile"))?target.id:value])));setFieldTabs(current=>current.filter(tab=>tab.id!==id));if(activeFieldTab===id)setActiveFieldTab(target.id);};
  const removeCustomField=(id:string)=>{setCustomFields(current=>current.filter(field=>field.id!==id));setFieldOrder(current=>current.filter(key=>key!=="custom:"+id));setFieldTabAssignments(current=>{const next={...current};delete next["custom:"+id];return next;});};
  const updateCustomFieldType=(field:CustomEntityField,type:CustomEntityField["type"])=>updateCustomField(field.id,{type,value:type==="boolean"?false:type==="number"?0:""});
  const moveField=(key:string,direction:-1|1)=>setFieldOrder(current=>{const ordered=[...current,...Object.keys(standard).filter(id=>!current.includes(id)).filter(id=>!hiddenFields.includes(id)),...customFields.map(field=>"custom:"+field.id).filter(id=>!current.includes(id))];const index=ordered.indexOf(key),next=index+direction;if(index<0||next<0||next>=ordered.length)return current;[ordered[index],ordered[next]]=[ordered[next],ordered[index]];return ordered;});
  const applyTemplate=(template:CharacterTemplate)=>{
    const tabs=template.fieldTabs?.length?template.fieldTabs.map(tab=>({...tab})):defaultTabs;
    const firstTab=tabs[0]?.id??"profile";
    const preferredTabs:Record<string,string>={appearance:"profile",traits:"personality",goals:"personality",fears:"personality",biography:"story",secrets:"story"};
    const nextFields=template.fields.map(def=>{
      const existing=customFields.find(field=>field.name.trim().toLocaleLowerCase()===def.name.trim().toLocaleLowerCase());
      if(existing)return {...existing,name:def.name,type:def.type,options:def.options??existing.options};
      const id=def.id&&!customFields.some(field=>field.id===def.id)?"field-"+def.id:"field-"+uid();
      return {id,name:def.name,type:def.type,value:def.type==="boolean"?false:def.type==="number"?0:"",options:def.options};
    });
    const validTab=(id:string|undefined)=>id&&tabs.some(tab=>tab.id===id)?id:firstTab;
    const assignments:Record<string,string>={};
    for(const key of Object.keys(standard))assignments[key]=validTab(template.fieldTabAssignments?.[key]??preferredTabs[key]);
    template.fields.forEach((def,index)=>{assignments["custom:"+nextFields[index].id]=validTab(template.fieldTabAssignments?.["custom:"+def.id]);});
    const idRemap=new Map<string,string>(template.fields.map((def,index)=>["custom:"+def.id,"custom:"+nextFields[index].id] as [string,string]));
    const nextOrder=(template.fieldOrder?.length?template.fieldOrder:defaultOrder).map(key=>idRemap.get(key)??key);
    setFieldLabels({...template.standardFieldLabels});
    setHiddenFields([...(template.hiddenStandardFields??[])]);
    setFieldOrder(nextOrder);
    setFieldTabs(tabs);
    setActiveFieldTab(firstTab);
    setFieldTabAssignments(assignments);
    setCustomFields(nextFields);
    setTemplateChoice(template.id);
    setTemplateMessage("Шаблон применён. Уже заполненные значения совпадающих полей сохранены.");
  };
  const saveTemplate=()=>{const cleanName=templateName.trim();if(!cleanName){setTemplateMessage("Укажи название шаблона.");return;}onSaveTemplate({storyId,name:cleanName,description:templateDescription.trim(),fields:customFields.map(({id,name,type,options})=>({id,name,type,options})),standardFieldLabels:{...fieldLabels},hiddenStandardFields:[...hiddenFields],fieldOrder:[...fieldOrder],fieldTabs:fieldTabs.map(tab=>({...tab})),fieldTabAssignments:{...fieldTabAssignments}});setTemplateMessage("Шаблон сохранён для этой книги.");setTemplateName("");setTemplateDescription("");};
  const visibleOrder=[...fieldOrder,...Object.keys(standard).filter(id=>!fieldOrder.includes(id)),...customFields.map(field=>"custom:"+field.id).filter(id=>!fieldOrder.includes(id))].filter((key,index,array)=>array.indexOf(key)===index);
  const activeTabHasFields=visibleOrder.some(key=>(standard[key]?!hiddenFields.includes(key):customFields.some(field=>"custom:"+field.id===key))&&(fieldTabAssignments[key]??"profile")===activeFieldTab);
  return <form onSubmit={e=>{e.preventDefault();if(name.trim())onSave({
    name:name.trim(),role,storyId,traits,notes:biography,appearance,biography,goals,fears,secrets,
    customFields:customFields.filter(field=>field.name.trim()).map(field=>({...field,name:field.name.trim()})),
    fieldLabels,hiddenStandardFields:hiddenFields,fieldOrder,fieldTabs,fieldTabAssignments,
    avatarImage: avatarImage || undefined,
    universeId: isAlternateUniverse && scope === "local" ? activeUniverseId : (canonUniverseId || undefined),
    baseCharacterId: isAlternateUniverse && scope === "local" ? (initial?.baseCharacterId ?? (initial?.id && initial.universeId !== activeUniverseId ? initial.id : undefined)) : undefined
  });}} className="form-body character-form">
    <details className="character-template-settings">
      <summary><span>Настройки шаблона и структуры</span><small>Применить шаблон, настроить вкладки и поля</small></summary>
      <div className="character-template-settings-body">
        <div className="character-template-picker"><label>Шаблон персонажа</label><div><select value={templateChoice} onChange={e=>{const found=templates.find(item=>item.id===e.target.value);if(found)applyTemplate(found);else setTemplateChoice("");}}><option value="">Без шаблона</option>{templates.map(template=><option key={template.id} value={template.id}>{template.name}</option>)}</select>{templateChoice&&<button type="button" className="secondary-button" onClick={()=>{const found=templates.find(item=>item.id===templateChoice);if(found){setTemplateName(found.name);setTemplateDescription(found.description??"");setTemplateMessage("Измени название или описание и сохрани обновлённый шаблон.");}}}>Сохранить как…</button>}</div></div>
        <p className="character-form-hint">Вкладки разделяют поля профиля. Любое поле, кроме имени и роли, можно удалить или перенести в другую вкладку.</p>
      </div>
    </details>
    <div className="character-editor-tabs">{fieldTabs.map(tab=><div className={"character-editor-tab "+(activeFieldTab===tab.id?"active":"")} key={tab.id}><input aria-label="Название вкладки" value={tab.name} onFocus={()=>setActiveFieldTab(tab.id)} onChange={e=>renameTab(tab.id,e.target.value)}/>{fieldTabs.length>1&&<button type="button" className="character-tab-remove" title="Удалить вкладку" onClick={()=>removeTab(tab.id)}>×</button>}</div>)}<div className="character-editor-add-tab"><input value={newTabName} onChange={e=>setNewTabName(e.target.value)} placeholder="Новая вкладка"/><button type="button" className="secondary-button" onClick={addTab} disabled={!newTabName.trim()}>+</button></div></div>
    {activeFieldTab===fieldTabs[0]?.id && <section className="character-form-section character-form-identity">
      <div className="character-form-section-heading"><div><b>Профиль</b><small>Имя, роль, портрет и принадлежность к истории</small></div></div>
      <div className="character-form-identity-grid">
        <div className="character-form-portrait-row"><ImageField label="Портрет персонажа" value={avatarImage} onChange={setAvatarImage} shape="avatar" hint="Портрет будет виден в карточках и связях."/></div>
        <div className="character-form-identity-fields">
          <Field label="Имя персонажа"><input autoFocus value={name} onChange={e=>setName(e.target.value)} placeholder="Имя и фамилия" required/></Field>
          <Field label="Роль в истории"><input value={role} onChange={e=>setRole(e.target.value)} placeholder="Главная героиня, антагонист..."/></Field>
          <Field label="История"><select value={storyId} onChange={e=>setStoryId(e.target.value)}><option value="">Без привязки</option>{stories.map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></Field>
          {isAlternateUniverse && <Field label="Где существует персонаж"><select value={scope} onChange={e=>setScope(e.target.value as "shared"|"local")}><option value="shared">Общий — канон и все альтернативы</option><option value="local">Только эта альтернатива: {activeUniverseName}</option></select><small className="field-hint">{scope==="shared"?"Изменения будут видны во всех вселенных.":"Будет создана отдельная версия. Канонический персонаж останется без изменений."}</small></Field>}
        </div>
      </div>
    </section>}
    <section className="character-form-section">
      <div className="character-form-section-heading"><div><b>Поля вкладки</b><small>Стандартные и собственные характеристики — в одной сетке.</small></div><button type="button" className="secondary-button" onClick={addCustomField}><Plus size={14}/> Добавить поле</button></div>
      <details className="character-field-settings"><summary>Вернуть или переименовать стандартные поля</summary><div className="character-field-settings-list">{Object.entries(standard).map(([key,field])=><div key={key}><label><input type="checkbox" checked={!hiddenFields.includes(key)} onChange={e=>setHiddenFields(current=>e.target.checked?current.filter(item=>item!==key):[...current,key])}/><input aria-label={"Название поля "+field.label} value={fieldLabels[key]??field.label} onChange={e=>setFieldLabels(current=>({...current,[key]:e.target.value}))}/></label></div>)}</div></details>
      
      <div className="character-unified-fields">{visibleOrder.filter(key=>(standard[key]?!hiddenFields.includes(key):customFields.some(field=>"custom:"+field.id===key))&&(fieldTabAssignments[key]??"profile")===activeFieldTab).map((key,index)=>{
        const field=standard[key];
        if(field)return <div className="character-unified-field" key={key}><div className="character-unified-field-head"><span>СТАНДАРТНОЕ ПОЛЕ</span><div><select aria-label="Вкладка поля" value={fieldTabAssignments[key]??"profile"} onChange={e=>setFieldTabAssignments(current=>({...current,[key]:e.target.value}))}>{fieldTabs.map(tab=><option key={tab.id} value={tab.id}>{tab.name}</option>)}</select><button type="button" onClick={()=>removeStandardField(key)} title="Удалить поле" aria-label="Удалить поле">×</button><button type="button" className="character-field-move" onClick={()=>moveField(key,-1)} title="Переместить выше">Выше</button><button type="button" className="character-field-move" onClick={()=>moveField(key,1)} title="Переместить ниже">Ниже</button></div></div><Field label={fieldLabels[key]??field.label}><textarea rows={key==="biography"||key==="secrets"?4:3} value={field.value} onChange={e=>field.set(e.target.value)} placeholder={field.placeholder}/></Field></div>;
        const custom=customFields.find(item=>"custom:"+item.id===key);if(!custom)return null;
        return <div className="character-unified-field" key={custom.id}><div className="character-unified-field-head"><span>СОБСТВЕННОЕ ПОЛЕ</span><div><select aria-label="Вкладка поля" value={fieldTabAssignments[key]??"profile"} onChange={e=>setFieldTabAssignments(current=>({...current,[key]:e.target.value}))}>{fieldTabs.map(tab=><option key={tab.id} value={tab.id}>{tab.name}</option>)}</select><button type="button" className="character-field-move" onClick={()=>moveField(key,-1)} title="Переместить выше">Выше</button><button type="button" className="character-field-move" onClick={()=>moveField(key,1)} title="Переместить ниже">Ниже</button><button type="button" onClick={()=>removeCustomField(custom.id)} title="Удалить поле" aria-label="Удалить поле">×</button></div></div><div className="character-custom-field-grid"><Field label="Название"><input value={custom.name} onChange={e=>updateCustomField(custom.id,{name:e.target.value})}/></Field><Field label="Тип"><select value={custom.type} onChange={e=>updateCustomFieldType(custom,e.target.value as CustomEntityField["type"])}><option value="text">Текст</option><option value="longText">Развёрнутый текст</option><option value="number">Число</option><option value="date">Дата</option><option value="boolean">Да / нет</option><option value="select">Список</option></select></Field></div>
          {custom.type==="boolean"?<label className="character-custom-boolean"><input type="checkbox" checked={Boolean(custom.value)} onChange={e=>updateCustomField(custom.id,{value:e.target.checked})}/> Да</label>:custom.type==="longText"?<Field label="Значение"><textarea rows={3} value={String(custom.value??"")} onChange={e=>updateCustomField(custom.id,{value:e.target.value})}/></Field>:custom.type==="select"?<><Field label="Варианты через запятую"><input value={(custom.options??[]).join(", ")} onChange={e=>updateCustomField(custom.id,{options:e.target.value.split(",").map(x=>x.trim()).filter(Boolean)})}/></Field><Field label="Значение"><select value={String(custom.value??"")} onChange={e=>updateCustomField(custom.id,{value:e.target.value})}><option value="">Не выбрано</option>{(custom.options??[]).map(option=><option key={option} value={option}>{option}</option>)}</select></Field></>:<Field label="Значение"><input type={custom.type==="number"?"number":custom.type==="date"?"date":"text"} value={String(custom.value??"")} onChange={e=>updateCustomField(custom.id,{value:custom.type==="number"?(e.target.value===""?"":Number(e.target.value)):e.target.value})}/></Field>}
        </div>;
      })}</div>{!activeTabHasFields&&<div className="character-custom-empty">В этой вкладке пока нет полей. Нажми «Добавить поле» или создай собственную характеристику.</div>}
    </section>
    <section className="character-form-section character-template-save">
      <div className="character-form-section-heading"><div><b>Сохранить как шаблон</b><small>Шаблон запомнит названия, порядок и типы полей, но не значения персонажа.</small></div></div>
      <div className="character-template-save-grid"><Field label="Название шаблона"><input value={templateName} onChange={e=>setTemplateName(e.target.value)} placeholder="Например, Романтический интерес"/></Field><Field label="Описание"><input value={templateDescription} onChange={e=>setTemplateDescription(e.target.value)} placeholder="Для персонажей любовных рутов"/></Field></div>
      <button type="button" className="secondary-button" onClick={saveTemplate}><Save size={14}/> Сохранить шаблон</button>{templateMessage&&<small className="character-form-hint">{templateMessage}</small>}
    </section>
    <div className="form-actions">{onDelete&&<button type="button" className="secondary-button danger-button" onClick={onDelete}><Trash2 size={14}/> Удалить</button>}<button type="button" className="secondary-button" onClick={onCancel}>Отмена</button><button className="primary-button"><Save size={15}/> Сохранить персонажа</button></div>
  </form>;
}

function CharacterProfileView({ character, stories, onEdit, onDelete }: { character: Character; stories: Story[]; onEdit: () => void; onDelete?: () => void }) {
  const tabs = character.fieldTabs?.length ? character.fieldTabs : [{id:"profile",name:"Профиль"},{id:"personality",name:"Характер"},{id:"story",name:"История"}];
  const [activeTab,setActiveTab] = useState(tabs[0]?.id ?? "profile");
  const story = stories.find(item=>item.id===character.storyId);
  const standard:Record<string,{label:string;value:string}> = {
    appearance:{label:character.fieldLabels?.appearance??"Внешность",value:character.appearance??""},
    traits:{label:character.fieldLabels?.traits??"Характер и личность",value:character.traits??""},
    biography:{label:character.fieldLabels?.biography??"Биография",value:character.biography??character.notes??""},
    goals:{label:character.fieldLabels?.goals??"Цели и мотивация",value:character.goals??""},
    fears:{label:character.fieldLabels?.fears??"Страхи и уязвимости",value:character.fears??""},
    secrets:{label:character.fieldLabels?.secrets??"Секреты",value:character.secrets??""}
  };
  const order=[...(character.fieldOrder??Object.keys(standard)),...Object.keys(standard).filter(key=>!(character.fieldOrder??[]).includes(key)),...(character.customFields??[]).map(field=>"custom:"+field.id)];
  const fields=order.filter((key,index)=>order.indexOf(key)===index).flatMap(key=>{
    if(standard[key]) {
      const field=standard[key];
      if((character.hiddenStandardFields??[]).includes(key)||!field.value.trim()||(character.fieldTabAssignments?.[key]??"profile")!==activeTab)return [];
      return [{id:key,label:field.label,value:field.value}];
    }
    const custom=(character.customFields??[]).find(field=>"custom:"+field.id===key);
    if(!custom||!custom.name.trim()||(character.fieldTabAssignments?.[key]??"profile")!==activeTab)return [];
    const value=custom.type==="boolean"?(custom.value?"Да":"Нет"):String(custom.value??"");
    if(!value.trim())return [];
    return [{id:custom.id,label:custom.name,value}];
  });
  const initials=character.name.split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0]).join("");
  return <div className="character-profile-view">
    <section className="character-profile-hero">
      <div className="character-profile-avatar">{character.avatarImage?<img src={character.avatarImage} alt={character.name}/>:<span>{initials||"?"}</span>}</div>
      <div className="character-profile-heading"><span className="character-profile-eyebrow">ПЕРСОНАЖ</span><h2>{character.name||"Без имени"}</h2><p>{character.role||"Роль не указана"}</p><div className="character-profile-meta">{story&&<span>{story.title}</span>}{character.universeId&&<span>Версия персонажа</span>}</div></div>
      <button type="button" className="primary-button character-profile-edit" onClick={onEdit}>Редактировать</button>
    </section>
    <nav className="character-profile-tabs" aria-label="Разделы профиля">{tabs.map(tab=><button type="button" key={tab.id} className={activeTab===tab.id?"active":""} onClick={()=>setActiveTab(tab.id)}>{tab.name}</button>)}</nav>
    <section className="character-profile-content">
      {fields.length ? <div className="character-profile-fields">{fields.map(field=><article className="character-profile-field" key={field.id}><h3>{field.label}</h3><p>{field.value}</p></article>)}</div> : <div className="character-profile-empty"><span>✦</span><b>Здесь пока тихо</b><p>В этом разделе ещё нет заполненных характеристик.</p><button type="button" className="secondary-button" onClick={onEdit}>Добавить информацию</button></div>}
    </section>
    {onDelete&&<div className="character-profile-footer"><button type="button" className="secondary-button danger-button" onClick={onDelete}>Удалить персонажа</button></div>}
  </div>;
}

function CharacterForm(props: { initial: Character|null; stories: Story[]; templates: CharacterTemplate[]; onSaveTemplate: (template: Omit<CharacterTemplate,"id">)=>void; activeUniverseId: string; canonUniverseId: string; activeUniverseName: string; onSave: (v: Omit<Character,"id">)=>void; onCancel: ()=>void; onDelete?: () => void }) {
  const [editing,setEditing]=useState(!props.initial);
  if(props.initial&&!editing) return <CharacterProfileView character={props.initial} stories={props.stories} onEdit={()=>setEditing(true)} onDelete={props.onDelete}/>;
  return <CharacterEditorForm {...props} onCancel={()=>{if(props.initial)setEditing(false);else props.onCancel();}}/>;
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