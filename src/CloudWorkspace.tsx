import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { Cloud, CloudOff, LogOut, LoaderCircle, ShieldCheck, RefreshCw } from "lucide-react";
import { loadDataAsync, saveDataAsync } from "./storage";
import CloudManagementPanel from "./CloudManagementPanel";
import {
  fetchCloudWorkspaceSnapshot, getCloudRevision, isCloudConfigured, readCloudWorkspace,
  setCloudRevision, setCloudUser, supabase, registerCloudDevice, heartbeatCloudDevice, writeCloudWorkspace
} from "./cloud";
import type { StudioData } from "./types";

type Props = { children: ReactNode };
type SyncStatus = "synced" | "error" | "conflict";

export default function CloudWorkspace({ children }: Props) {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showAccountSettings, setShowAccountSettings] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [localData, setLocalData] = useState<StudioData | null>(null);
  const [cloudData, setCloudData] = useState<StudioData | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("synced");
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [manualSyncBusy, setManualSyncBusy] = useState(false);
  const [pendingRemote, setPendingRemote] = useState<StudioData | null>(null);
  const [pendingRevision, setPendingRevision] = useState<string | null>(null);
  const lastSyncedData = useRef<StudioData | null>(null);
  const configured = isCloudConfigured();

  useEffect(() => {
    if (!supabase) { setChecking(false); return; }
    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) setMessage(error.message);
      setUser(data.session?.user ?? null);
      setChecking(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "PASSWORD_RECOVERY") { setRecoveryMode(true); setMessage("Задай новый пароль для своего аккаунта."); }
      setUser(session?.user ?? null);
      if (!session) {
        setCloudUser(null); setReady(false); setLocalData(null); setCloudData(null);
        lastSyncedData.current = null; setPendingRemote(null); setPendingRevision(null);
      }
    });
    const onSync = (event: Event) => {
      const detail = (event as CustomEvent<{status?: string; message?: string; data?: StudioData; updatedAt?: string}>).detail;
      if (detail?.status === "synced") {
        setSyncStatus("synced");
        setLastSyncAt(detail.updatedAt ?? new Date().toISOString());
        if (detail.data) lastSyncedData.current = detail.data;
        setMessage("");
      } else if (detail?.status === "conflict") {
        setSyncStatus("conflict");
        if (detail.message) setMessage(detail.message);
      } else if (detail?.status === "error") {
        setSyncStatus("error");
        if (detail.message) setMessage("Локально сохранено, но облако пока не обновилось: " + detail.message);
      }
    };
    window.addEventListener("story-studio-cloud-sync", onSync);
    return () => { active = false; listener.subscription.unsubscribe(); window.removeEventListener("story-studio-cloud-sync", onSync); };
  }, []);

  useEffect(() => {
    if (!user || !supabase || ready || localData) return;
    let active = true;
    setCloudUser(user);
    setBusy(true);
    Promise.all([loadDataAsync(), readCloudWorkspace(user.id)]).then(([local, cloud]) => {
      if (!active) return;
      if (!cloud) {
        return saveDataAsync(local).then(result => {
          if (!result.ok) throw new Error(result.error || "Не удалось сохранить локальные данные.");
          lastSyncedData.current = local;
        setLastSyncAt(new Date().toISOString());
          if (active) setReady(true);
        });
      }
      setLocalData(local);
      setCloudData(cloud);
    }).catch(error => { if (active) setMessage(error instanceof Error ? error.message : "Не удалось подключиться к облаку."); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [user, ready, localData]);

  useEffect(() => {
    if (!user || !ready) return;
    let active = true;
    let checkingRemote = false;
    const checkRemote = async () => {
      if (!active || checkingRemote || pendingRemote) return;
      checkingRemote = true;
      try {
        const snapshot = await fetchCloudWorkspaceSnapshot(user.id);
        if (!active || !snapshot.workspace || !snapshot.updatedAt || snapshot.updatedAt === getCloudRevision()) return;
        const local = await loadDataAsync();
        if (!active) return;
        if (lastSyncedData.current && JSON.stringify(local) === JSON.stringify(lastSyncedData.current)) {
          setCloudRevision(snapshot.updatedAt);
          const saved = await saveDataAsync(snapshot.workspace, { syncCloud: false });
          if (!saved.ok) throw new Error(saved.error || "Не удалось применить облачную версию.");
          lastSyncedData.current = snapshot.workspace;
          setLastSyncAt(snapshot.updatedAt);
          window.dispatchEvent(new CustomEvent("story-studio-remote-workspace", { detail: { workspace: snapshot.workspace } }));
          setSyncStatus("synced");
          setMessage("");
        } else {
          setPendingRemote(snapshot.workspace);
          setPendingRevision(snapshot.updatedAt);
          setSyncStatus("conflict");
          setMessage("На другом устройстве изменена мастерская. Выбери, какую версию оставить.");
        }
      } catch (error) {
        if (active) {
          setSyncStatus("error");
          setMessage(error instanceof Error ? error.message : "Не удалось проверить облачную версию.");
        }
      } finally { checkingRemote = false; }
    };
    const interval = window.setInterval(checkRemote, 12000);
    checkRemote();
    return () => { active = false; window.clearInterval(interval); };
  }, [user, ready, pendingRemote]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setMessage("");
    try {
      const result = mode === "signup"
        ? await supabase.auth.signUp({ email: email.trim(), password })
        : await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) throw result.error;
      if (mode === "signup" && !result.data.session) setMessage("Проверь почту и подтверди адрес. После этого вернись сюда и войди.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Не удалось выполнить вход.");
    } finally { setBusy(false); }
  }

  async function requestPasswordReset() {
    if (!supabase || !email.trim()) { setMessage("Сначала введи адрес электронной почты."); return; }
    setBusy(true); setMessage("");
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + window.location.pathname });
      if (error) throw error;
      setMessage("Письмо для сброса пароля отправлено. Открой ссылку из письма на этом устройстве.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Не удалось отправить письмо."); }
    finally { setBusy(false); }
  }

  async function updateRecoveredPassword(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true); setMessage("");
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      setRecoveryMode(false); setPassword(""); setMessage("Пароль обновлён. Продолжаем вход в мастерскую.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Не удалось обновить пароль."); }
    finally { setBusy(false); }
  }

  async function chooseSource(source: "local" | "cloud") {
    if (!user) return;
    setBusy(true); setMessage("");
    try {
      const chosen = source === "cloud" ? cloudData : localData;
      if (!chosen) throw new Error("Выбранные данные недоступны.");
      setCloudUser(user);
      if (source === "cloud") {
        const result = await saveDataAsync(chosen, { syncCloud: false });
        if (!result.ok) throw new Error(result.error || "Не удалось загрузить данные из облака.");
        lastSyncedData.current = chosen;
        setLastSyncAt(new Date().toISOString());
        window.dispatchEvent(new CustomEvent("story-studio-remote-workspace", { detail: { workspace: chosen } }));
      } else {
        const result = await saveDataAsync(chosen);
        if (!result.ok) throw new Error(result.error || "Не удалось сохранить локальные данные в облаке.");
        lastSyncedData.current = chosen;
      }
      setReady(true);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Не удалось завершить синхронизацию.");
    } finally { setBusy(false); }
  }

  async function resolveConflict(source: "cloud" | "local") {
    if (!user || !pendingRemote || !pendingRevision) return;
    setBusy(true); setMessage("");
    try {
      setCloudRevision(pendingRevision);
      if (source === "cloud") {
        const result = await saveDataAsync(pendingRemote, { syncCloud: false });
        if (!result.ok) throw new Error(result.error || "Не удалось применить облачную версию.");
        lastSyncedData.current = pendingRemote;
        setLastSyncAt(pendingRevision);
        window.dispatchEvent(new CustomEvent("story-studio-remote-workspace", { detail: { workspace: pendingRemote } }));
      } else {
        const local = await loadDataAsync();
        const result = await saveDataAsync(local);
        if (!result.ok) throw new Error(result.error || "Не удалось сохранить локальную версию.");
        lastSyncedData.current = local;
      }
      setPendingRemote(null); setPendingRevision(null); setSyncStatus("synced");
      setMessage("Синхронизация восстановлена.");
    } catch (error) {
      setSyncStatus("error");
      setMessage(error instanceof Error ? error.message : "Не удалось разрешить конфликт.");
    } finally { setBusy(false); }
  }

  async function manualSync() {
    if (!user || manualSyncBusy) return;
    setManualSyncBusy(true); setMessage("");
    try {
      const [local, remote] = await Promise.all([loadDataAsync(), fetchCloudWorkspaceSnapshot(user.id)]);
      if (remote.workspace && remote.updatedAt && remote.updatedAt !== getCloudRevision()) {
        if (lastSyncedData.current && JSON.stringify(local) === JSON.stringify(lastSyncedData.current)) {
          setCloudRevision(remote.updatedAt);
          const saved = await saveDataAsync(remote.workspace, { syncCloud: false });
          if (!saved.ok) throw new Error(saved.error || "Не удалось загрузить облачную версию.");
          lastSyncedData.current = remote.workspace;
          setLastSyncAt(remote.updatedAt);
          window.dispatchEvent(new CustomEvent("story-studio-remote-workspace", { detail: { workspace: remote.workspace } }));
          setSyncStatus("synced"); setMessage("Получены последние изменения из облака.");
        } else {
          setPendingRemote(remote.workspace); setPendingRevision(remote.updatedAt);
          setSyncStatus("conflict"); setMessage("Изменения есть и на этом устройстве, и в облаке. Выбери версию для разрешения конфликта.");
        }
      } else {
        await writeCloudWorkspace(local);
        lastSyncedData.current = local;
        setLastSyncAt(new Date().toISOString());
        setSyncStatus("synced");
        setMessage("Синхронизация завершена.");
      }
    } catch (error) {
      setSyncStatus("error");
      setMessage(error instanceof Error ? error.message : "Не удалось выполнить синхронизацию.");
    } finally { setManualSyncBusy(false); }
  }

  useEffect(() => {
    if (!user || !ready) return;
    const onOffline = () => { setSyncStatus("error"); setMessage("Нет соединения. Изменения сохраняются локально и будут отправлены после восстановления сети."); };
    const onOnline = () => { setMessage("Соединение восстановлено. Проверяем облако…"); void manualSync(); };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    if (!navigator.onLine) onOffline();
    return () => { window.removeEventListener("offline", onOffline); window.removeEventListener("online", onOnline); };
  }, [user, ready]);

  useEffect(() => {
    if (!user || !ready) return;
    let active = true;
    let deviceKey = "";
    const register = async () => {
      try {
        deviceKey = await registerCloudDevice();
        const allowed = await heartbeatCloudDevice(deviceKey);
        if (!allowed && active) await supabase?.auth.signOut();
      } catch (error) { if (active) setMessage(error instanceof Error ? error.message : "Не удалось зарегистрировать устройство."); }
    };
    void register();
    const interval = window.setInterval(async () => {
      if (!deviceKey || !active) return;
      try {
        const allowed = await heartbeatCloudDevice(deviceKey);
        if (!allowed && active) {
          setMessage("Доступ этого устройства отозван. Выполняем выход.");
          await supabase?.auth.signOut();
        }
      } catch { /* A temporary network loss must not sign the author out. */ }
    }, 30000);
    return () => { active = false; window.clearInterval(interval); };
  }, [user, ready]);

  async function updateAccount(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    if (!newEmail.trim() && !newPassword) { setMessage("Укажи новый адрес почты или новый пароль."); return; }
    setBusy(true); setMessage("");
    try {
      const attributes: { email?: string; password?: string } = {};
      if (newEmail.trim()) attributes.email = newEmail.trim();
      if (newPassword) attributes.password = newPassword;
      const { error } = await supabase.auth.updateUser(attributes);
      if (error) throw error;
      const notices = [newEmail.trim() ? "Для смены почты проверь письмо подтверждения." : "", newPassword ? "Пароль обновлён." : ""].filter(Boolean);
      setMessage(notices.join(" "));
      setNewEmail(""); setNewPassword("");
      if (!newEmail.trim()) setShowAccountSettings(false);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Не удалось обновить данные аккаунта."); }
    finally { setBusy(false); }
  }

  async function signOut() {
    if (!supabase) return;
    setBusy(true);
    try { await supabase.auth.signOut(); setCloudUser(null); setReady(false); }
    finally { setBusy(false); }
  }

  if (!configured) return <main className="cloud-gate"><section className="cloud-card"><CloudOff size={30}/><h1>Облачное подключение не настроено</h1><p>Добавь в GitHub Actions Variables переменные VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY, затем запусти новую сборку сайта.</p></section></main>;
  if (checking) return <main className="cloud-gate"><section className="cloud-card"><LoaderCircle className="cloud-spin"/><p>Проверяем сессию…</p></section></main>;
  if (recoveryMode) return <main className="cloud-gate"><section className="cloud-card"><div className="cloud-brand"><Cloud size={24}/><span>Story Studio</span></div><h1>Новый пароль</h1><p>Придумай новый пароль для доступа к мастерской.</p><form onSubmit={updateRecoveredPassword} className="cloud-form"><label>Новый пароль<input type="password" autoComplete="new-password" minLength={8} value={password} onChange={event => setPassword(event.target.value)} required/></label><button className="cloud-primary" disabled={busy}>{busy ? "Сохраняем…" : "Сохранить пароль"}</button></form>{message && <p className="cloud-message">{message}</p>}</section></main>;
  if (!user) return <main className="cloud-gate"><section className="cloud-card"><div className="cloud-brand"><Cloud size={24}/><span>Story Studio</span></div><h1>{mode === "signin" ? "Вход в мастерскую" : "Создать аккаунт"}</h1><p>Войди, чтобы открывать свои книги на компьютере и телефоне.</p><form onSubmit={submit} className="cloud-form"><label>Электронная почта<input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required/></label><label>Пароль<input type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"} minLength={8} value={password} onChange={event => setPassword(event.target.value)} required/></label><button className="cloud-primary" disabled={busy}>{busy ? "Подождите…" : mode === "signin" ? "Войти" : "Зарегистрироваться"}</button></form>{mode === "signin" && <button className="cloud-link" disabled={busy} onClick={requestPasswordReset}>Забыли пароль?</button>}<button className="cloud-link" onClick={() => {setMode(mode === "signin" ? "signup" : "signin");setMessage("");}}>{mode === "signin" ? "Нет аккаунта? Зарегистрироваться" : "Уже есть аккаунт? Войти"}</button>{message && <p className="cloud-message">{message}</p>}<small>Данные хранятся в личном пространстве Supabase и защищены политиками доступа.</small></section></main>;
  if (!ready) return <main className="cloud-gate"><section className="cloud-card"><Cloud size={30}/><h1>Подключаем твою мастерскую</h1>{cloudData ? <><p>В облаке уже есть рабочее пространство. Локальные данные останутся в этом браузере, пока ты не выберешь источник.</p><div className="cloud-choice"><button className="cloud-primary" disabled={busy} onClick={() => chooseSource("cloud")}>Загрузить данные из облака</button><button className="cloud-secondary" disabled={busy} onClick={() => chooseSource("local")}>Заменить облако локальными данными</button></div></> : <p>{busy ? "Проверяем и переносим локальную мастерскую в облако…" : "Подготовка синхронизации…"}</p>}{message && <p className="cloud-message">{message}</p>}</section></main>;

  return <><div className="cloud-account-bar"><span><ShieldCheck size={15}/> {user.email}</span><span className={syncStatus === "error" ? "cloud-status error" : syncStatus === "conflict" ? "cloud-status conflict" : "cloud-status"}>{syncStatus === "error" ? "Облако: ошибка" : syncStatus === "conflict" ? "Нужно разрешить конфликт" : "Облако синхронизировано"}</span><small className="cloud-last-sync">{lastSyncAt ? "Обмен: "+new Date(lastSyncAt).toLocaleString("ru-RU") : "Обмен ещё не отмечен"}</small><button onClick={manualSync} disabled={busy || manualSyncBusy}><RefreshCw size={14}/> {manualSyncBusy ? "Синхронизация…" : "Синхронизировать"}</button><button onClick={() => { setShowAccountSettings(value => !value); setMessage(""); }} disabled={busy}>Настройки аккаунта</button><button onClick={signOut} disabled={busy}><LogOut size={14}/> Выйти</button></div>
    {showAccountSettings && <section className="cloud-account-settings"><form onSubmit={updateAccount}><strong>Безопасность аккаунта</strong><label>Новая электронная почта<input type="email" autoComplete="email" placeholder={user.email ?? "Новый адрес"} value={newEmail} onChange={event => setNewEmail(event.target.value)}/></label><label>Новый пароль<input type="password" autoComplete="new-password" minLength={8} placeholder="Не менее 8 символов" value={newPassword} onChange={event => setNewPassword(event.target.value)}/></label><div><button className="cloud-primary" disabled={busy}>{busy ? "Сохраняем…" : "Сохранить изменения"}</button><button type="button" className="cloud-secondary" onClick={() => setShowAccountSettings(false)}>Закрыть</button></div></form></section>}
    {message && !pendingRemote && <div className="cloud-account-notice">{message}</div>}
    <CloudManagementPanel userId={user.id} onRestore={async data => { const result = await saveDataAsync(data, { syncCloud: false }); if (!result.ok) throw new Error(result.error || "Не удалось сохранить восстановленную мастерскую локально."); await writeCloudWorkspace(data); lastSyncedData.current = data; setLastSyncAt(new Date().toISOString()); setSyncStatus("synced"); window.dispatchEvent(new CustomEvent("story-studio-remote-workspace", { detail: { workspace: data } })); }}/>
    {message && (syncStatus !== "synced" || pendingRemote) && <div className={syncStatus === "conflict" ? "cloud-warning cloud-conflict" : "cloud-warning"}><span>{message}</span>{pendingRemote && <div className="cloud-conflict-actions"><button className="cloud-primary" disabled={busy} onClick={() => resolveConflict("cloud")}><RefreshCw size={14}/> Использовать облачную версию</button><button className="cloud-secondary" disabled={busy} onClick={() => resolveConflict("local")}>Оставить версию этого устройства</button></div>}</div>}
    {children}</>;
}
