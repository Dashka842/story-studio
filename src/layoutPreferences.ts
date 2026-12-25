export type LayoutPresetName = "Написание" | "Персонажи" | "Сюжет" | "Редактирование" | "Мир";
export type WorkspaceLayoutSnapshot = {
  sidebarWidth: number;
  sidebarSide: "left" | "right";
  sidebarCollapsed: boolean;
  sidebarHidden: boolean;
  theme: "midnight" | "graphite" | "light";
  accent: string;
  fontFamily: "dm" | "manrope" | "system" | "serif";
  fontScale: number;
  density: "comfortable" | "compact";
  preset: LayoutPresetName;
};
export type SavedWorkspaceLayout = { id: string; name: string; config: WorkspaceLayoutSnapshot };
export type WorkspaceLayoutConfig = WorkspaceLayoutSnapshot & { savedLayouts: SavedWorkspaceLayout[] };
const DEFAULT: WorkspaceLayoutConfig = {
  sidebarWidth: 258, sidebarSide: "left", sidebarCollapsed: false, sidebarHidden: false,
  theme: "midnight", accent: "#a78bfa", fontFamily: "dm", fontScale: 1, density: "comfortable",
  preset: "Написание", savedLayouts: []
};
const KEY = "story-studio-layout-v1";
const clone = (value: WorkspaceLayoutConfig): WorkspaceLayoutConfig => ({ ...value, savedLayouts: value.savedLayouts.map(item => ({...item,config:{...item.config}})) });
function valid(value: Partial<WorkspaceLayoutConfig> | null | undefined): WorkspaceLayoutConfig {
  if (!value || typeof value !== "object") return clone(DEFAULT);
  return {
    ...DEFAULT, ...value,
    sidebarWidth: Math.max(190,Math.min(420,Number(value.sidebarWidth)||DEFAULT.sidebarWidth)),
    sidebarSide: value.sidebarSide === "right" ? "right" : "left",
    theme: value.theme === "light" || value.theme === "graphite" ? value.theme : "midnight",
    accent: /^#[0-9a-f]{6}$/i.test(value.accent ?? "") ? value.accent! : DEFAULT.accent,
    fontFamily: ["dm","manrope","system","serif"].includes(value.fontFamily ?? "") ? value.fontFamily! : "dm",
    fontScale: Math.max(.85,Math.min(1.3,Number(value.fontScale)||1)),
    density: value.density === "compact" ? "compact" : "comfortable",
    preset: (["Написание","Персонажи","Сюжет","Редактирование","Мир"] as string[]).includes(value.preset ?? "") ? value.preset! : DEFAULT.preset,
    savedLayouts: Array.isArray(value.savedLayouts) ? value.savedLayouts.filter(item => item && typeof item.name === "string" && item.config).slice(0,20) : []
  };
}
function storageKey(storyId: string | null) { return KEY + (storyId ? ":book:" + storyId : ":library"); }
export function loadLayoutPreferences(storyId: string | null): WorkspaceLayoutConfig {
  try { return valid(JSON.parse(localStorage.getItem(storageKey(storyId)) || "null")); } catch { return clone(DEFAULT); }
}
export function saveLayoutPreferences(storyId: string | null, config: WorkspaceLayoutConfig): void {
  try { localStorage.setItem(storageKey(storyId),JSON.stringify(config)); } catch (error) { console.warn("Story Studio: не удалось сохранить раскладку.",error); }
}
export const DEFAULT_LAYOUT = clone(DEFAULT);
export function applyLayoutPreset(name: LayoutPresetName, current: WorkspaceLayoutConfig): WorkspaceLayoutConfig {
  const widths: Record<LayoutPresetName,number> = { "Написание":258,"Персонажи":286,"Сюжет":240,"Редактирование":220,"Мир":300 };
  const densities: Record<LayoutPresetName,WorkspaceLayoutConfig["density"]> = { "Написание":"comfortable","Персонажи":"comfortable","Сюжет":"compact","Редактирование":"compact","Мир":"comfortable" };
  return { ...current,preset:name,sidebarWidth:widths[name],sidebarHidden:false,sidebarCollapsed:false,density:densities[name] };
}
