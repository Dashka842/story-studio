import { createClient, type User } from "@supabase/supabase-js";
import type { StudioData } from "./types";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const publishableKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const supabase = url && publishableKey ? createClient(url, publishableKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
}) : null;

let activeUserId: string | null = null;
let syncQueue: Promise<void> = Promise.resolve();

export function setCloudUser(user: User | null) {
  activeUserId = user?.id ?? null;
}

export function isCloudConfigured() {
  return Boolean(supabase);
}

export async function readCloudWorkspace(userId: string): Promise<StudioData | null> {
  if (!supabase) throw new Error("Supabase не настроен. Проверь переменные VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY.");
  const { data, error } = await supabase.from("user_workspaces").select("workspace").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return data?.workspace && typeof data.workspace === "object" ? data.workspace as StudioData : null;
}

export async function writeCloudWorkspace(data: StudioData): Promise<void> {
  if (!supabase || !activeUserId) return;
  const userId = activeUserId;
  const write = syncQueue.then(async () => {
    const { error } = await supabase!.from("user_workspaces").upsert({
      user_id: userId,
      workspace: data,
      updated_at: new Date().toISOString()
    }, { onConflict: "user_id" });
    if (error) throw error;
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("story-studio-cloud-sync", { detail: { status: "synced" } }));
  });
  syncQueue = write.catch(error => {
    if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("story-studio-cloud-sync", { detail: { status: "error", message: error instanceof Error ? error.message : "Ошибка облачной синхронизации." } }));
  });
  await write;
}
