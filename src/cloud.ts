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
  });
  syncQueue = write.catch(error => {
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("story-studio-cloud-sync", {
      detail: { status: "error", message: error instanceof Error ? error.message : "Ошибка облачной синхронизации." }
    }));
  });
  await write;
}
