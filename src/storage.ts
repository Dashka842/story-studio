import type { StudioData } from "./types";
import { writeCloudWorkspace } from "./cloud";

const KEY = "story-studio-data-v1";
const RECOVERY_KEY = `${KEY}.recovery`;
export const CURRENT_SCHEMA_VERSION = 7;

export const initialData: StudioData = {
  schemaVersion: CURRENT_SCHEMA_VERSION,
  stories: [
    { id: "story-demo", title: "Вторая жизнь злодейки", genre: "Романтическое фэнтези", status: "В разработке", description: "Героиня попадает в тело персонажа, которому по оригинальному сюжету суждено погибнуть. После первой смерти история начинается заново — но мир уже изменился.", updatedAt: "Сегодня" },
    { id: "story-idea", title: "Город за туманом", genre: "Мистика", status: "Идея", description: "Город, который появляется на картах только в определённые ночи.", updatedAt: "Недавно" }
  ],
  characters: [
    { id: "char-alex", name: "Александр Вейр", role: "Наследник престола", storyId: "story-demo", traits: "Сдержанный, наблюдательный, недоверчивый", notes: "Боится оказаться пешкой в чужой игре. Скрывает, что знает о грядущей катастрофе." },
    { id: "char-maria", name: "Мария Эстель", role: "Подруга героини", storyId: "story-demo", traits: "Общительная, проницательная, самолюбивая", notes: "Её настоящие мотивы пока не определены." }
  ],
  notes: [
    { id: "note-loop", title: "Правила повторной жизни", text: "После смерти героиня возвращается к началу истории. Часть памяти сохраняется, но мир может реагировать на изменения иначе.", category: "Механика", storyId: "story-demo", kind: "note" },
    { id: "note-video", title: "Вступительный ролик", text: "Показать короткую версию оригинального сюжета до того, как героиня попадёт в историю.", category: "Сцена", storyId: "story-demo", kind: "idea" }
  ],
  tasks: [],
  chats: [],
  trash: [],
  entityTypes: [],
  entities: [],
  relations: [],
  universes: [],
  universeOverrides: [],
  scenes: [],
  choices: [],
  calendars: [],
  timelineEvents: [],
  knowledgeClaims: [],
  memories: [],
  assets: [],
  aiActionHistory: [],
  aiSettings: { mode: "coauthor", profile: "literary-editor", autoMode: true, confirmationLevel: "important", contextMaterialIds: [], includeChatMemory: true, protectSpoilers: true },
  comments: [],
  publications: [],
  betaTests: [],
  betaParticipants: [],
  betaFeedback: [],
  layouts: [],
  mapLayouts: [],
  automationRules: [],
  aiWorkflows: [],
  aiWorkflowRuns: [],
  auditLog: [],
  revisions: []
};

/** Validates and upgrades an imported backup before it can replace the active workspace. */
export function parseBackup(value: unknown): StudioData {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Файл не содержит резервную копию Story Studio.");
  }
  const source = value as Record<string, unknown>;
  if (typeof source.schemaVersion === "number" && source.schemaVersion > CURRENT_SCHEMA_VERSION) {
    throw new Error("Эта копия создана более новой версией Story Studio. Обнови приложение перед восстановлением.");
  }
  const normalized = normalize(source);
  if (!normalized) {
    throw new Error("В копии отсутствуют обязательные разделы историй, персонажей или заметок.");
  }
  return normalized;
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : [];
}

function normalize(value: unknown): StudioData | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  if (!Array.isArray(v.stories) || !Array.isArray(v.characters) || !Array.isArray(v.notes)) return null;

  return {
    ...v,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    stories: v.stories as StudioData["stories"],
    characters: v.characters as StudioData["characters"],
    notes: (v.notes as StudioData["notes"]).map(n => ({
      ...n,
      kind: n.kind ?? (n.category === "Идея" ? "idea" : "note")
    })),
    tasks: asArray(v.tasks),
    chats: asArray(v.chats),
    trash: asArray(v.trash),
    entityTypes: asArray(v.entityTypes),
    entities: asArray(v.entities),
    relations: asArray(v.relations),
    universes: asArray(v.universes),
    universeOverrides: asArray(v.universeOverrides),
    scenes: asArray(v.scenes),
    choices: asArray(v.choices),
    calendars: asArray(v.calendars),
    timelineEvents: asArray(v.timelineEvents),
    knowledgeClaims: asArray(v.knowledgeClaims),
    memories: asArray(v.memories),
    assets: asArray(v.assets),
    aiActionHistory: asArray(v.aiActionHistory),
    aiSettings: v.aiSettings && typeof v.aiSettings === "object" ? v.aiSettings as StudioData["aiSettings"] : initialData.aiSettings,
    comments: asArray(v.comments),
    publications: asArray(v.publications),
    betaTests: asArray(v.betaTests),
    betaParticipants: asArray(v.betaParticipants),
    betaFeedback: asArray(v.betaFeedback),
    layouts: asArray(v.layouts),
    mapLayouts: asArray(v.mapLayouts),
    automationRules: asArray(v.automationRules),
    aiWorkflows: asArray(v.aiWorkflows),
    aiWorkflowRuns: asArray(v.aiWorkflowRuns).map((run: any) => run.status === "running" || run.status === "queued" ? { ...run, status: "failed", error: "Задача прервалась при закрытии или перезагрузке вкладки.", finishedAt: new Date().toISOString(), steps: (run.steps ?? []).map((step: any) => step.status === "running" ? { ...step, status: "failed", error: "Вкладка была закрыта до завершения шага." } : step) } : run),
    auditLog: asArray(v.auditLog),
    revisions: asArray(v.revisions)
  } as StudioData;
}


const DB_NAME = "story-studio-local";
const DB_VERSION = 1;
const STORE_NAME = "workspace";
const WORKSPACE_KEY = "main";
let workspaceWriteQueue: Promise<void> = Promise.resolve();

function openWorkspaceDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB недоступен в этом браузере."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Не удалось открыть локальную базу данных."));
    request.onblocked = () => reject(new Error("Обновление локальной базы заблокировано другой вкладкой."));
  });
}

function readWorkspace(db: IDBDatabase): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(WORKSPACE_KEY);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Не удалось прочитать локальные данные."));
  });
}

function writeWorkspace(db: IDBDatabase, value: StudioData): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(value, WORKSPACE_KEY);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Не удалось сохранить локальные данные."));
    transaction.onabort = () => reject(transaction.error ?? new Error("Сохранение локальных данных отменено."));
  });
}

/** Loads the IndexedDB workspace, migrating the existing localStorage snapshot once. */
export async function loadDataAsync(): Promise<StudioData> {
  let db: IDBDatabase | undefined;
  try {
    db = await openWorkspaceDb();
    const stored = normalize(await readWorkspace(db));
    if (stored) return stored;
    const legacy = loadData();
    await writeWorkspace(db, legacy);
    return legacy;
  } catch (error) {
    console.warn("Story Studio: IndexedDB недоступен, используется резервное хранилище браузера.", error);
    return loadData();
  } finally {
    db?.close();
  }
}

/** Writes the full workspace to IndexedDB; localStorage remains a best-effort recovery fallback. */
export async function saveDataAsync(data: StudioData, options: { syncCloud?: boolean } = {}): Promise<SaveResult> {
  let db: IDBDatabase | undefined;
  try {
    const normalized = { ...data, schemaVersion: CURRENT_SCHEMA_VERSION };
    const bytes = new Blob([JSON.stringify(normalized)]).size;
    db = await openWorkspaceDb();
    const write = workspaceWriteQueue.then(() => writeWorkspace(db!, normalized));
    workspaceWriteQueue = write.catch(() => undefined);
    await write;
    try {
      localStorage.setItem(KEY, JSON.stringify(normalized));
    } catch {
      // IndexedDB is the primary store and is not affected by localStorage quota failures.
    }
    try {
      if (options.syncCloud !== false) await writeCloudWorkspace(normalized);
    } catch (cloudError) {
      // Keep the local save successful; CloudWorkspace displays the sync warning.
      console.warn("Story Studio: локальные данные сохранены, облачная синхронизация не завершилась.", cloudError);
    }
    return { ok: true, bytes, savedAt: new Date().toISOString() };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Не удалось сохранить данные.";
    console.warn("Story Studio: не удалось сохранить в IndexedDB.", error);
    const fallback = saveData(data);
    return fallback.ok ? fallback : { ok: false, bytes: 0, error: message || fallback.error };
  } finally {
    db?.close();
  }
}

export function loadData(): StudioData {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return initialData;
    try {
      const normalized = normalize(JSON.parse(raw));
      if (normalized) return normalized;
    } catch {
      // Keep the original payload below so it can be downloaded for manual recovery.
    }
    try { localStorage.setItem(RECOVERY_KEY, raw); } catch { /* The browser may be out of quota. */ }
    return initialData;
  } catch {
    return initialData;
  }
}

export function hasRecoveryCopy(): boolean {
  try { return Boolean(localStorage.getItem(RECOVERY_KEY)); } catch { return false; }
}

export function exportRecoveryCopy(): void {
  const raw = localStorage.getItem(RECOVERY_KEY);
  if (!raw) return;
  const blob = new Blob([raw], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "story-studio-recovery-copy.json";
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type SaveResult = { ok: boolean; bytes: number; savedAt?: string; error?: string };

export function saveData(data: StudioData): SaveResult {
  try {
    const serialized = JSON.stringify({ ...data, schemaVersion: CURRENT_SCHEMA_VERSION });
    const bytes = new Blob([serialized]).size;
    localStorage.setItem(KEY, serialized);
    if (localStorage.getItem(KEY) !== serialized) throw new Error("Проверка записи не пройдена.");
    return { ok: true, bytes, savedAt: new Date().toISOString() };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Недостаточно места или браузер запретил запись.";
    console.warn("Story Studio: не удалось сохранить данные в этом браузере.", error);
    return { ok: false, bytes: 0, error: message };
  }
}

export function exportBackup(data: StudioData): void {
  const serialized = JSON.stringify({ ...data, schemaVersion: CURRENT_SCHEMA_VERSION }, null, 2);
  const blob = new Blob([serialized], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `story-studio-backup-${new Date().toISOString().slice(0, 10)}.json`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getStorageUsage(data: StudioData): { bytes: number; megabytes: string } {
  const bytes = new Blob([JSON.stringify(data)]).size;
  return { bytes, megabytes: (bytes / (1024 * 1024)).toFixed(2) };
}
