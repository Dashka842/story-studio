import { useEffect, useState } from "react";
import { Archive, Clock3, HardDrive, Laptop, RefreshCw, RotateCcw, ShieldCheck, Smartphone, Trash2 } from "lucide-react";
import type { StudioData } from "./types";
import { parseBackup } from "./storage";
import {
  createCloudCheckpoint, getBackupPreferences, getCloudHealth, getCloudStorageUsage,
  listCloudDevices, listCloudRevisions, revokeCloudDevice, restoreCloudCheckpoint,
  saveBackupPreferences, supabase
} from "./cloud";
import type { CloudDevice, CloudRevision } from "./cloud";

type Props = { userId: string; onRestore: (data: StudioData) => Promise<void> };
const dateLabel = (value: string) => new Date(value).toLocaleString("ru-RU", { dateStyle:"medium", timeStyle:"short" });
const bytesLabel = (value: number) => value < 1024*1024 ? (value/1024).toFixed(1)+" КБ" : (value/(1024*1024)).toFixed(2)+" МБ";

function mergeStoryBackup(current: StudioData, backup: StudioData, storyId: string): StudioData {
  const keys = ["characters","notes","tasks","chats","entityTypes","entities","entityFieldTemplates","relations","universes","universeOverrides","scenes","choices","plotVariables","calendars","timelineEvents","knowledgeClaims","memories","assets","comments","publications","betaTests","betaParticipants","betaFeedback","automationRules","aiWorkflows","aiWorkflowRuns","aiActionHistory","auditLog","revisions","layouts","mapLayouts"] as const;
  const result = { ...current, stories: current.stories.filter(item => item.id !== storyId).concat(backup.stories.filter(item => item.id === storyId)) } as StudioData;
  const sceneIds = new Set([...(current.scenes ?? []), ...(backup.scenes ?? [])].filter(item => item.storyId === storyId).map(item => item.id));
  const betaTestIds = new Set([...(current.betaTests ?? []), ...(backup.betaTests ?? [])].filter(item => item.storyId === storyId).map(item => item.id));
  for (const key of keys) {
    const currentRows = ((current[key] ?? []) as unknown as Array<Record<string, unknown>>);
    const backupRows = ((backup[key] ?? []) as unknown as Array<Record<string, unknown>>);
    const belongs = (row: Record<string, unknown>) => row.storyId === storyId || (key === "choices" && sceneIds.has(String(row.sceneId))) || ((key === "betaParticipants" || key === "betaFeedback") && betaTestIds.has(String(row.betaTestId))) || ((key === "layouts" || key === "mapLayouts") && row.storyId === storyId);
    (result as unknown as Record<string, unknown>)[key] = currentRows.filter(row => !belongs(row)).concat(backupRows.filter(belongs));
  }
  result.trash = [...current.trash.filter(item => !("storyId" in item.payload) || item.payload.storyId !== storyId), ...backup.trash.filter(item => "storyId" in item.payload && item.payload.storyId === storyId)];
  return result;
}

export default function CloudManagementPanel({ userId, onRestore }: Props) {
  const [open,setOpen] = useState(false);
  const [loading,setLoading] = useState(false);
  const [message,setMessage] = useState("");
  const [revisions,setRevisions] = useState<CloudRevision[]>([]);
  const [devices,setDevices] = useState<CloudDevice[]>([]);
  const [usage,setUsage] = useState<{workspace_bytes:number;history_bytes:number;total_bytes:number;revision_count:number}|null>(null);
  const [health,setHealth] = useState<Record<string,unknown>|null>(null);
  const [prefs,setPrefs] = useState({enabled:true,interval_hours:24,retention_count:20,warning_threshold_mb:0});
  const [currentKey,setCurrentKey] = useState("");

  async function refresh() {
    setLoading(true); setMessage("");
    try {
      const [r,d,u,h,p] = await Promise.all([listCloudRevisions(),listCloudDevices(),getCloudStorageUsage(),getCloudHealth(),getBackupPreferences()]);
      setRevisions(r); setDevices(d); setUsage(u); setHealth(h); setPrefs(p);
      setCurrentKey(localStorage.getItem("story-studio-device-key") ?? "");
    } catch(error) { setMessage(error instanceof Error ? error.message : "Не удалось загрузить управление облаком."); }
    finally { setLoading(false); }
  }
  useEffect(() => { if(open) void refresh(); },[open,userId]);

  async function checkpoint() {
    setLoading(true);
    try { await createCloudCheckpoint("Ручная точка восстановления"); await refresh(); setMessage("Точка восстановления создана."); }
    catch(error) { setMessage(error instanceof Error ? error.message : "Не удалось создать точку."); }
    finally { setLoading(false); }
  }
  async function restoreWhole(item: CloudRevision) {
    if(!window.confirm("Восстановить всю мастерскую на состояние от "+dateLabel(item.created_at)+"? Текущая версия останется в истории.")) return;
    setLoading(true);
    try {
      parseBackup(item.workspace);
      await restoreCloudCheckpoint(item.id);
      const { fetchCloudWorkspaceSnapshot, setCloudRevision } = await import("./cloud");
      const { data: session } = await (await import("./cloud")).supabase!.auth.getSession();
      const snapshot = await fetchCloudWorkspaceSnapshot(session.session!.user.id);
      if(!snapshot.workspace) throw new Error("Восстановленная копия не найдена.");
      setCloudRevision(snapshot.updatedAt);
      await onRestore(snapshot.workspace);
      await refresh(); setMessage("Вся мастерская восстановлена.");
    } catch(error) { setMessage(error instanceof Error ? error.message : "Не удалось восстановить мастерскую."); }
    finally { setLoading(false); }
  }
  async function restoreBook(item: CloudRevision, storyId: string) {
    if(!window.confirm("Восстановить только эту книгу и связанные материалы? Остальные книги останутся без изменений.")) return;
    setLoading(true);
    try {
      parseBackup(item.workspace);
      const { loadDataAsync } = await import("./storage");
      const current = await loadDataAsync();
      await onRestore(mergeStoryBackup(current,item.workspace,storyId));
      await refresh(); setMessage("Книга восстановлена из выбранной точки.");
    } catch(error) { setMessage(error instanceof Error ? error.message : "Не удалось восстановить книгу."); }
    finally { setLoading(false); }
  }
  async function savePrefs() {
    setLoading(true);
    try { await saveBackupPreferences(prefs); setMessage("Расписание резервирования сохранено."); }
    catch(error) { setMessage(error instanceof Error ? error.message : "Не удалось сохранить расписание."); }
    finally { setLoading(false); }
  }
  async function removeDevice(device: CloudDevice) {
    if(device.device_key===currentKey) return;
    if(!window.confirm("Отключить это устройство? При следующей проверке оно завершит работу с облаком.")) return;
    setLoading(true);
    try { await revokeCloudDevice(device.id); await refresh(); setMessage("Устройство помечено для отключения."); }
    catch(error) { setMessage(error instanceof Error ? error.message : "Не удалось отключить устройство."); }
    finally { setLoading(false); }
  }

  return <section className="cloud-management">
    <button className="cloud-management-toggle" onClick={()=>setOpen(v=>!v)}><span><HardDrive size={16}/> Управление облаком</span><span>{open?"Свернуть":"История, копии, устройства и диагностика"}</span></button>
    {open && <div className="cloud-management-body">
      <div className="cloud-management-heading"><div><strong>Облачное хранилище</strong><small>История изменений, восстановление и состояние синхронизации.</small></div><button className="cloud-secondary" onClick={()=>void refresh()} disabled={loading}><RefreshCw size={14}/> Обновить</button></div>
      {message && <p className="cloud-management-message" role="status">{message}</p>}
      <div className="cloud-management-grid">
        <article><h3><Archive size={15}/> Резервные копии</h3><p>Автоматические снимки выполняются сервером по расписанию. Они не зависят от того, открыт ли сайт.</p><label className="cloud-check"><input type="checkbox" checked={prefs.enabled} onChange={e=>setPrefs(v=>({...v,enabled:e.target.checked}))}/> Автоматическое резервирование</label><label>Интервал<select value={prefs.interval_hours} onChange={e=>setPrefs(v=>({...v,interval_hours:Number(e.target.value)}))}><option value={6}>Каждые 6 часов</option><option value={12}>Каждые 12 часов</option><option value={24}>Каждые сутки</option><option value={72}>Каждые 3 дня</option><option value={168}>Каждую неделю</option><option value={720}>Каждые 30 дней</option></select></label><label>Хранить последних копий<input type="number" min="3" max="100" value={prefs.retention_count} onChange={e=>setPrefs(v=>({...v,retention_count:Math.max(3,Math.min(100,Number(e.target.value)||3))}))}/></label><label>Порог предупреждения о размере, МБ (0 — выключен)<input type="number" min="0" max="100000" value={prefs.warning_threshold_mb} onChange={e=>setPrefs(v=>({...v,warning_threshold_mb:Math.max(0,Math.min(100000,Number(e.target.value)||0))}))}/></label><button className="cloud-primary" disabled={loading} onClick={()=>void savePrefs()}>Сохранить расписание</button><button className="cloud-secondary" disabled={loading} onClick={()=>void checkpoint()}>Создать точку сейчас</button></article>
        <article><h3><HardDrive size={15}/> Использование хранилища</h3>{usage ? <><div className="cloud-usage-number">{bytesLabel(usage.total_bytes)}</div>{prefs.warning_threshold_mb>0 && usage.total_bytes>=prefs.warning_threshold_mb*1024*1024 && <p className="cloud-management-message">Достигнут заданный порог использования облачного хранилища.</p>}<p>Рабочая мастерская: {bytesLabel(usage.workspace_bytes)}</p><p>История и точки: {bytesLabel(usage.history_bytes)}</p><p>Записей истории: {usage.revision_count}</p><small>Показывается фактический размер данных аккаунта. Лимит проекта Supabase зависит от тарифа и не предоставляется клиентскому API.</small></> : <p>Нет данных.</p>}</article>
      </div>
      <article className="cloud-management-section"><h3><Clock3 size={15}/> История изменений и восстановление</h3>{revisions.length===0?<p>История пока пуста. Создай первую точку восстановления.</p>:revisions.map(item=><div className="cloud-revision" key={item.id}><div><strong>{item.label || (item.revision_kind==="scheduled"?"Автоматическая копия":item.revision_kind==="manual"?"Ручная точка":item.revision_kind==="restore"?"Восстановление":"Изменение облака")}</strong><small>{dateLabel(item.created_at)} · {bytesLabel(item.size_bytes)}</small></div><div className="cloud-revision-actions"><button className="cloud-secondary" disabled={loading} onClick={()=>{try{parseBackup(item.workspace);setMessage("Копия проверена: структура и обязательные разделы на месте.");}catch(error){setMessage(error instanceof Error?error.message:"Копия повреждена.");}}}>Проверить</button><button className="cloud-secondary" disabled={loading} onClick={()=>void restoreWhole(item)}>Вся мастерская</button><select aria-label="Выбрать книгу для восстановления" defaultValue="" onChange={e=>{const id=e.target.value;if(id)void restoreBook(item,id);e.currentTarget.value="";}} disabled={loading}><option value="">Восстановить книгу…</option>{item.workspace.stories.map(story=><option key={story.id} value={story.id}>{story.title}</option>)}</select></div></div>)}</article>
      <article className="cloud-management-section"><h3><Laptop size={15}/> Устройства и сессии приложения</h3><p>Здесь показаны браузеры, которые подключались к мастерской. Отключённое устройство завершит доступ при следующей проверке соединения; завершить все токены Supabase можно через выход на всех устройствах.</p><button className="cloud-secondary" disabled={loading} onClick={async()=>{if(!window.confirm("Завершить все сеансы Supabase, включая текущий? Потребуется войти снова на устройствах."))return;setLoading(true);const {error}=await supabase!.auth.signOut({scope:"global"});if(error)setMessage(error.message);setLoading(false);}}>Завершить все сеансы</button>{devices.map(device=><div className="cloud-device" key={device.id}><div><strong>{device.device_name} {device.device_key===currentKey?"· Это устройство":""}</strong><small>Последняя активность: {dateLabel(device.last_seen)}{device.revoked_at?" · Отключено":""}</small></div>{device.device_key!==currentKey && !device.revoked_at && <button className="cloud-secondary" disabled={loading} onClick={()=>void removeDevice(device)}><Trash2 size={13}/> Отключить</button>}</div>)}</article>
      <article className="cloud-management-section"><h3><ShieldCheck size={15}/> Диагностика и восстановление после сбоев</h3><p>{health ? "Проверка выполнена: "+dateLabel(String(health.checked_at)) : "Диагностика ещё не запускалась."}</p>{health && <div className="cloud-health-grid">{Object.entries(health).filter(([key])=>key.endsWith("_available")||key==="workspace_payload_valid"||key==="workspace_rls_enabled").map(([key,value])=><span key={key}>{String(key).replace(/_/g," ")}: {value?"доступно":"недоступно"}</span>)}</div>}<p>Проверяются наличие мастерской, таблиц истории, расписания и реестра устройств. Целостность содержимого дополнительно контролируется при чтении и восстановлении JSON.</p></article>
    </div>}
  </section>;
}
