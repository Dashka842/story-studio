import { createClient, type User } from "@supabase/supabase-js";
import type { StudioData } from "./types";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const publishableKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase = url && publishableKey ? createClient(url, publishableKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
}) : null;

let activeUserId: string | null = null;
let cloudRevision: string | null = null;
let syncQueue: Promise<void> = Promise.resolve();

export function setCloudUser(user: User | null) {
  if (activeUserId !== user?.id) cloudRevision = null;
  activeUserId = user?.id ?? null;
}

export function getCloudRevision() {
  return cloudRevision;
}

export function setCloudRevision(revision: string | null) {
  cloudRevision = revision;
}

export function isCloudConfigured() {
  return Boolean(supabase);
}

export type CloudWorkspaceSnapshot = { workspace: StudioData | null; updatedAt: string | null };

export async function fetchCloudWorkspaceSnapshot(userId: string): Promise<CloudWorkspaceSnapshot> {
  if (!supabase) throw new Error("Supabase не настроен. Проверь переменные VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY.");
  const { data, error } = await supabase.from("user_workspaces")
    .select("workspace, updated_at").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return {
    workspace: data?.workspace && typeof data.workspace === "object" ? data.workspace as StudioData : null,
    updatedAt: data?.updated_at ?? null
  };
}

export async function readCloudWorkspace(userId: string): Promise<StudioData | null> {
  const snapshot = await fetchCloudWorkspaceSnapshot(userId);
  cloudRevision = snapshot.updatedAt;
  return snapshot.workspace;
}

export async function writeCloudWorkspace(data: StudioData): Promise<void> {
  if (!supabase || !activeUserId) return;
  const userId = activeUserId;
  const write = syncQueue.then(async () => {
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const updatedAt = new Date().toISOString();
        if (cloudRevision) {
          const { data: saved, error } = await supabase!.from("user_workspaces")
            .update({ workspace: data, updated_at: updatedAt })
            .eq("user_id", userId).eq("updated_at", cloudRevision)
            .select("updated_at").maybeSingle();
          if (error) throw error;
          if (!saved) {
            window.dispatchEvent(new CustomEvent("story-studio-cloud-sync", {
              detail: { status: "conflict", message: "В облаке появилась более новая версия. Выбери, какую версию оставить." }
            }));
            throw new Error("Облачная версия изменилась на другом устройстве. Сначала разреши конфликт синхронизации.");
          }
          cloudRevision = saved.updated_at;
        } else {
          const { data: saved, error } = await supabase!.from("user_workspaces")
            .upsert({ user_id: userId, workspace: data, updated_at: updatedAt }, { onConflict: "user_id" })
            .select("updated_at").single();
          if (error) throw error;
          cloudRevision = saved.updated_at;
        }
        if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("story-studio-cloud-sync", {
          detail: { status: "synced", data, updatedAt: cloudRevision }
        }));
        return;
      } catch (error) {
        lastError = error;
        if (error instanceof Error && error.message.includes("Сначала разреши конфликт")) throw error;
        if (attempt < 2) await new Promise(resolve => window.setTimeout(resolve, 700 * (attempt + 1)));
      }
    }
    throw lastError instanceof Error ? lastError : new Error("Облачная синхронизация не удалась после повторных попыток.");
  });
  syncQueue = write.catch(error => {
    if (error instanceof Error && error.message.includes("Сначала разреши конфликт")) return;
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("story-studio-cloud-sync", {
      detail: { status: "error", message: error instanceof Error ? error.message : "Ошибка облачной синхронизации." }
    }));
  });
  await write;
}

export type CloudRevision = { id: string; workspace: StudioData; revision_kind: string; label: string | null; size_bytes: number; created_at: string };
export type CloudDevice = { id: string; device_key: string; device_name: string; user_agent: string | null; last_seen: string; created_at: string; revoked_at: string | null };

export async function createCloudCheckpoint(label?: string): Promise<string> {
  if (!supabase) throw new Error("Облачное хранилище не настроено.");
  const { data, error } = await supabase.rpc("create_workspace_checkpoint", { p_label: label ?? null });
  if (error) throw error;
  return data as string;
}
export async function listCloudRevisions(): Promise<CloudRevision[]> {
  if (!supabase) throw new Error("Облачное хранилище не настроено.");
  const { data, error } = await supabase.from("workspace_revisions")
    .select("id,workspace,revision_kind,label,size_bytes,created_at")
    .order("created_at", { ascending: false }).limit(50);
  if (error) throw error;
  return (data ?? []) as CloudRevision[];
}
export async function restoreCloudCheckpoint(id: string): Promise<void> {
  if (!supabase) throw new Error("Облачное хранилище не настроено.");
  const { error } = await supabase.rpc("restore_workspace_checkpoint", { p_checkpoint_id: id });
  if (error) throw error;
  const session = await supabase.auth.getSession();
  const userId = session.data.session?.user.id;
  if (!userId) throw new Error("Сессия истекла. Войди снова.");
  const snapshot = await fetchCloudWorkspaceSnapshot(userId);
  cloudRevision = snapshot.updatedAt;
}
export async function getCloudStorageUsage(): Promise<{workspace_bytes:number;history_bytes:number;total_bytes:number;revision_count:number}> {
  if (!supabase) throw new Error("Облачное хранилище не настроено.");
  const { data, error } = await supabase.rpc("get_workspace_storage_usage");
  if (error) throw error;
  return data as {workspace_bytes:number;history_bytes:number;total_bytes:number;revision_count:number};
}
export async function getCloudHealth(): Promise<Record<string, unknown>> {
  if (!supabase) throw new Error("Облачное хранилище не настроено.");
  const { data, error } = await supabase.rpc("get_workspace_health");
  if (error) throw error;
  return data as Record<string, unknown>;
}
export async function getBackupPreferences(): Promise<{enabled:boolean;interval_hours:number;retention_count:number;warning_threshold_mb:number}> {
  if (!supabase) throw new Error("Облачное хранилище не настроено.");
  const { data, error } = await supabase.from("workspace_backup_preferences")
    .select("enabled,interval_hours,retention_count,warning_threshold_mb").maybeSingle();
  if (error) throw error;
  return data ?? {enabled:true,interval_hours:24,retention_count:20,warning_threshold_mb:0};
}
export async function saveBackupPreferences(value: {enabled:boolean;interval_hours:number;retention_count:number;warning_threshold_mb:number}): Promise<void> {
  if (!supabase) throw new Error("Облачное хранилище не настроено.");
  const { data: session } = await supabase.auth.getSession();
  const userId = session.session?.user.id;
  if (!userId) throw new Error("Сессия истекла. Войди снова.");
  const { error } = await supabase.from("workspace_backup_preferences")
    .upsert({user_id:userId,...value,updated_at:new Date().toISOString()},{onConflict:"user_id"});
  if (error) throw error;
}
function getDeviceKey(): string {
  const key = "story-studio-device-key";
  let value = localStorage.getItem(key);
  if (!value) { value = crypto.randomUUID(); localStorage.setItem(key,value); }
  return value;
}
export async function registerCloudDevice(): Promise<string> {
  if (!supabase) throw new Error("Облачное хранилище не настроено.");
  const { data: session } = await supabase.auth.getSession();
  const userId = session.session?.user.id;
  if (!userId) throw new Error("Сессия истекла. Войди снова.");
  const deviceKey = getDeviceKey();
  const ua = navigator.userAgent;
  const deviceName = /Android|iPhone|iPad/i.test(ua) ? "Мобильное устройство" : /Windows/i.test(ua) ? "Компьютер Windows" : /Mac/i.test(ua) ? "Компьютер Mac" : "Браузер";
  const { error } = await supabase.from("workspace_devices").upsert({
    user_id:userId,device_key:deviceKey,device_name:deviceName,user_agent:ua,last_seen:new Date().toISOString(),revoked_at:null
  },{onConflict:"user_id,device_key"});
  if (error) throw error;
  return deviceKey;
}
export async function listCloudDevices(): Promise<CloudDevice[]> {
  if (!supabase) throw new Error("Облачное хранилище не настроено.");
  const { data, error } = await supabase.from("workspace_devices")
    .select("id,device_key,device_name,user_agent,last_seen,created_at,revoked_at")
    .order("last_seen",{ascending:false});
  if (error) throw error;
  return (data ?? []) as CloudDevice[];
}
export async function heartbeatCloudDevice(deviceKey: string): Promise<boolean> {
  if (!supabase) return false;
  const { data: session } = await supabase.auth.getSession();
  const userId = session.session?.user.id;
  if (!userId) return false;
  const { data, error } = await supabase.from("workspace_devices").update({last_seen:new Date().toISOString()})
    .eq("user_id",userId).eq("device_key",deviceKey).select("revoked_at").maybeSingle();
  if (error) throw error;
  return Boolean(data && !data.revoked_at);
}
export async function revokeCloudDevice(id: string): Promise<void> {
  if (!supabase) throw new Error("Облачное хранилище не настроено.");
  const { error } = await supabase.from("workspace_devices").update({revoked_at:new Date().toISOString()}).eq("id",id);
  if (error) throw error;
}
