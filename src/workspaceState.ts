export type WorkspacePreferences = {
  selectedStoryId: string | null;
  librarySection: string;
  bookSections: Record<string, string>;
};

const KEY = "story-studio-workspace-preferences-v1";
const DEFAULTS: WorkspacePreferences = {
  selectedStoryId: null,
  librarySection: "overview",
  bookSections: {}
};

/** Navigation preferences are kept separately from manuscript content and backups. */
export function loadWorkspacePreferences(): WorkspacePreferences {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULTS;
    const value = JSON.parse(raw) as Partial<WorkspacePreferences>;
    return {
      selectedStoryId: typeof value.selectedStoryId === "string" ? value.selectedStoryId : null,
      librarySection: typeof value.librarySection === "string" ? value.librarySection : DEFAULTS.librarySection,
      bookSections: value.bookSections && typeof value.bookSections === "object" && !Array.isArray(value.bookSections)
        ? Object.fromEntries(Object.entries(value.bookSections).filter((entry): entry is [string, string] => typeof entry[1] === "string"))
        : {}
    };
  } catch {
    return DEFAULTS;
  }
}

export function saveWorkspacePreferences(preferences: WorkspacePreferences): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(preferences));
  } catch (error) {
    console.warn("Story Studio: не удалось сохранить состояние навигации.", error);
  }
}
