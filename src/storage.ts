import type { StudioData } from "./types";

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
