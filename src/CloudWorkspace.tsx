import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { Cloud, CloudOff, LogOut, LoaderCircle, ShieldCheck } from "lucide-react";
import { loadDataAsync, saveDataAsync } from "./storage";
import { isCloudConfigured, readCloudWorkspace, setCloudUser, supabase } from "./cloud";
import type { StudioData } from "./types";

type Props = { children: ReactNode };

export default function CloudWorkspace({ children }: Props) {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [ready, setReady] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [localData, setLocalData] = useState<StudioData | null>(null);
  const [cloudData, setCloudData] = useState<StudioData | null>(null);
  const [syncStatus, setSyncStatus] = useState<"synced" | "error">("synced");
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
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUser(session?.user ?? null);
      if (!session) { setCloudUser(null); setReady(false); setLocalData(null); setCloudData(null); }
    });
    const onSync = (event: Event) => {
      const detail = (event as CustomEvent<{status?: string; message?: string}>).detail;
      setSyncStatus(detail?.status === "error" ? "error" : "synced");
      if (detail?.message) setMessage("Локально сохранено, но облако пока не обновилось: " + detail.message);
    };
    window.addEventListener("story-studio-cloud-sync", onSync);
    return () => { active = false; listener.subscription.unsubscribe(); window.removeEventListener("story-studio-cloud-sync", onSync); };
  }, []);

  useEffect(() => {
    if (!user || !supabase || ready || localData) return;
    let active = true;
    setBusy(true);
    Promise.all([loadDataAsync(), readCloudWorkspace(user.id)]).then(([local, cloud]) => {
      if (!active) return;
      if (!cloud) {
        setCloudUser(user);
        return saveDataAsync(local).then(result => {
          if (!result.ok) throw new Error(result.error || "Не удалось сохранить локальные данные.");
          if (active) setReady(true);
        });
      }
      setLocalData(local);
      setCloudData(cloud);
    }).catch(error => { if (active) setMessage(error instanceof Error ? error.message : "Не удалось подключиться к облаку."); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [user, ready, localData]);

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

  async function chooseSource(source: "local" | "cloud") {
    if (!user) return;
    setBusy(true); setMessage("");
    try {
      const chosen = source === "cloud" ? cloudData : localData;
      if (!chosen) throw new Error("Выбранные данные недоступны.");
      setCloudUser(user);
      const result = await saveDataAsync(chosen);
      if (!result.ok) throw new Error(result.error || "Не удалось сохранить данные.");
      setReady(true);
    } catch (error) {
      setCloudUser(null);
      setMessage(error instanceof Error ? error.message : "Не удалось завершить синхронизацию.");
    } finally { setBusy(false); }
  }

  async function signOut() {
    if (!supabase) return;
    setBusy(true);
    try { await supabase.auth.signOut(); setCloudUser(null); setReady(false); }
    finally { setBusy(false); }
  }

  if (!configured) return <main className="cloud-gate"><section className="cloud-card"><CloudOff size={30}/><h1>Облачное подключение не настроено</h1><p>Добавь в GitHub Actions Variables переменные VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY, затем запусти новую сборку сайта.</p></section></main>;
  if (checking) return <main className="cloud-gate"><section className="cloud-card"><LoaderCircle className="cloud-spin"/><p>Проверяем сессию…</p></section></main>;
  if (!user) return <main className="cloud-gate"><section className="cloud-card"><div className="cloud-brand"><Cloud size={24}/><span>Story Studio</span></div><h1>{mode === "signin" ? "Вход в мастерскую" : "Создать аккаунт"}</h1><p>Войди, чтобы открывать свои книги на компьютере и телефоне.</p><form onSubmit={submit} className="cloud-form"><label>Электронная почта<input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} required/></label><label>Пароль<input type="password" autoComplete={mode === "signin" ? "current-password" : "new-password"} minLength={8} value={password} onChange={event => setPassword(event.target.value)} required/></label><button className="cloud-primary" disabled={busy}>{busy ? "Подождите…" : mode === "signin" ? "Войти" : "Зарегистрироваться"}</button></form><button className="cloud-link" onClick={() => {setMode(mode === "signin" ? "signup" : "signin");setMessage("");}}>{mode === "signin" ? "Нет аккаунта? Зарегистрироваться" : "Уже есть аккаунт? Войти"}</button>{message && <p className="cloud-message">{message}</p>}<small>Данные хранятся в личном пространстве Supabase и защищены политиками доступа.</small></section></main>;
  if (!ready) return <main className="cloud-gate"><section className="cloud-card"><Cloud size={30}/><h1>Подключаем твою мастерскую</h1>{cloudData ? <><p>В облаке уже есть рабочее пространство. Локальные данные останутся в этом браузере, пока ты не выберешь источник.</p><div className="cloud-choice"><button className="cloud-primary" disabled={busy} onClick={() => chooseSource("cloud")}>Загрузить данные из облака</button><button className="cloud-secondary" disabled={busy} onClick={() => chooseSource("local")}>Заменить облако локальными данными</button></div></> : <p>{busy ? "Проверяем и переносим локальную мастерскую в облако…" : "Подготовка синхронизации…"}</p>}{message && <p className="cloud-message">{message}</p>}</section></main>;

  return <><div className="cloud-account-bar"><span><ShieldCheck size={15}/> {user.email}</span><span className={syncStatus === "error" ? "cloud-status error" : "cloud-status"}>{syncStatus === "error" ? "Облако: ошибка синхронизации" : "Облачный аккаунт подключён"}</span><button onClick={signOut} disabled={busy}><LogOut size={14}/> Выйти</button></div>{message && <div className="cloud-warning">{message}</div>}{children}</>;
}
