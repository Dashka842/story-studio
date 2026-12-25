import { useMemo, useState } from "react";
import { Image, FileText, Paperclip, Sparkles, Trash2, Copy, Search } from "lucide-react";
import type { StudioAsset, StudioData } from "./types";

type Props = { data: StudioData; storyId: string | null; onDataChange: (next: StudioData | ((prev: StudioData) => StudioData)) => void };

export default function AssetsLibrary({ data, storyId, onDataChange }: Props) {
  const [query, setQuery] = useState("");
  const [promptSubject, setPromptSubject] = useState("");
  const [promptStyle, setPromptStyle] = useState("Кинематографичная цифровая иллюстрация, детализированная живопись");
  const [promptMood, setPromptMood] = useState("");
  const [promptDetails, setPromptDetails] = useState("");
  const [promptText, setPromptText] = useState("");
  const [error, setError] = useState("");
  const assets = useMemo(() => (data.assets ?? []).filter(item => !storyId || !item.storyId || item.storyId === storyId).filter(item => !query || (item.name + " " + item.description + " " + item.tags.join(" ")).toLowerCase().includes(query.toLowerCase())), [data.assets, storyId, query]);

  async function addFiles(files: FileList | null) {
    if (!files?.length) return;
    setError("");
    let pendingSize = (data.assets ?? []).reduce((total, item) => total + item.size, 0);
    for (const file of Array.from(files)) {
      const isImage = file.type.startsWith("image/");
      const isText = /^(text\/|application\/(json|xml))/.test(file.type) || /\.(txt|md|csv|json|xml)$/i.test(file.name);
      if (!isImage && !isText) { setError("Пока поддерживаются изображения PNG, JPEG, WebP и текстовые файлы TXT, MD, CSV, JSON, XML. PDF и DOCX добавим отдельным импортёром."); continue; }
      if (isImage && !["image/png","image/jpeg","image/webp"].includes(file.type)) { setError("Для передачи изображений ИИ пока поддерживаются PNG, JPEG и WebP."); continue; }
      if (file.size > (isImage ? 700 * 1024 : 180 * 1024)) { setError(isImage ? "Изображение больше 700 КБ. Уменьши его перед загрузкой." : "Текстовый файл больше 180 КБ."); continue; }
      if (pendingSize + file.size > 2_500 * 1024) { setError("Локальная библиотека ограничена 2,5 МБ, чтобы не переполнить хранилище браузера. Удали ненужные файлы или уменьши изображения."); continue; }
      pendingSize += file.size;
      const reader = new FileReader();
      reader.onload = () => {
        const asset: StudioAsset = { id: "asset-" + Date.now() + "-" + Math.random().toString(36).slice(2,7), storyId: storyId ?? undefined, name: file.name, mimeType: file.type || "text/plain", size: file.size, dataUrl: isImage ? String(reader.result) : undefined, textContent: isText ? String(reader.result).slice(0, 120000) : undefined, tags: [], createdAt: new Date().toISOString() };
        onDataChange(prev => ({ ...prev, assets: [asset, ...(prev.assets ?? [])] }));
      };
      if (isImage) reader.readAsDataURL(file); else reader.readAsText(file);
    }
  }

  function removeAsset(asset: StudioAsset) {
    if (!confirm("Удалить файл «" + asset.name + "» из библиотеки?")) return;
    onDataChange(prev => ({ ...prev, assets: (prev.assets ?? []).filter(item => item.id !== asset.id) }));
  }

  function buildPrompt() {
    const prompt = [promptSubject.trim() || "Визуальный концепт для художественной истории", promptDetails.trim(), "Стиль: " + promptStyle, promptMood.trim() ? "Атмосфера и свет: " + promptMood.trim() : "", "Сохраняй целостность дизайна персонажа/мира, читаемый силуэт, продуманную композицию. Не добавляй текст, подписи, водяные знаки или логотипы."].filter(Boolean).join("\n\n");
    setPromptText(prompt);
  }

  async function copyPrompt() {
    try { await navigator.clipboard.writeText(promptText); }
    catch { setError("Не удалось скопировать запрос. Выдели его и скопируй вручную."); }
  }

  return <section className="assets-library">
    <div className="assistant-heading"><div><div className="eyebrow">ВИЗУАЛЬНЫЕ МАТЕРИАЛЫ КНИГИ</div><h1>Файлы и визуальный соавтор</h1><p>Храни референсы, иллюстрации и текстовые материалы рядом с книгой. Файлы сохраняются локально в этом браузере.</p></div>
      <label className="primary-button asset-upload-button"><Paperclip size={15}/> Добавить файлы<input type="file" multiple accept="image/png,image/jpeg,image/webp,.txt,.md,.csv,.json,.xml" onChange={event => { void addFiles(event.target.files); event.currentTarget.value = ""; }}/></label>
    </div>
    {error && <div className="assistant-error">{error}</div>}
    <div className="assets-grid">
      <div className="panel book-panel">
        <div className="panel-heading"><div><h3>Библиотека материалов</h3><p>{assets.length} файлов · изображения и текстовые референсы</p></div></div>
        <label className="ai-context-search"><Search size={16}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Найти файл, описание или тег"/></label>
        <div className="asset-card-grid">{assets.map(asset => <article className="asset-card" key={asset.id}>
          {asset.dataUrl ? <img src={asset.dataUrl} alt={asset.name}/> : <div className="asset-file-preview"><FileText size={30}/><span>{asset.mimeType}</span></div>}
          <div className="asset-card-body"><b title={asset.name}>{asset.name}</b><small>{Math.max(1,Math.round(asset.size/1024))} КБ · {asset.textContent ? "текстовый материал" : "изображение"}</small>
            {asset.description && <p>{asset.description}</p>}
            <div className="asset-card-actions"><button className="text-button" onClick={() => { const description = prompt("Описание и роль файла в книге", asset.description ?? ""); if (description !== null) onDataChange(prev => ({ ...prev, assets: (prev.assets ?? []).map(item => item.id === asset.id ? { ...item, description } : item) })); }}><Sparkles size={13}/> Описание</button><button className="text-button danger-text" onClick={() => removeAsset(asset)}><Trash2 size={13}/></button></div>
          </div>
        </article>)}</div>
        {!assets.length && <div className="asset-empty"><Image size={28}/><p>Пока нет материалов. Добавь портреты, карты, референсы или текстовые заметки.</p></div>}
      </div>
      <div className="panel book-panel visual-prompt-panel">
        <div className="panel-heading"><div><h3><Sparkles size={16}/> Визуальный соавтор</h3><p>Собери точное техническое задание для иллюстрации или концепт-арта.</p></div></div>
        <label className="field"><span>Что изображаем?</span><input value={promptSubject} onChange={event => setPromptSubject(event.target.value)} placeholder="Персонаж, локация, предмет, сцена…"/></label>
        <label className="field"><span>Стиль</span><select value={promptStyle} onChange={event => setPromptStyle(event.target.value)}><option>Кинематографичная цифровая иллюстрация, детализированная живопись</option><option>Мягкая акварель и тонкая графика</option><option>Реалистичный концепт-арт для кино</option><option>Стилизованная книжная иллюстрация</option><option>Аниме с выразительной композицией</option><option>Изометрическая карта фэнтезийного мира</option><option>Минималистичная инфографика</option></select></label>
        <label className="field"><span>Атмосфера, палитра, освещение</span><input value={promptMood} onChange={event => setPromptMood(event.target.value)} placeholder="Холодный рассвет, туман, серебристо-синяя палитра…"/></label>
        <label className="field"><span>Детали и обязательные элементы</span><textarea rows={4} value={promptDetails} onChange={event => setPromptDetails(event.target.value)} placeholder="Внешность, одежда, эпоха, архитектура, ракурс, композиция…"/></label>
        <button className="primary-button" onClick={buildPrompt}><Sparkles size={14}/> Составить визуальное задание</button>
        {promptText && <div className="visual-prompt-output"><textarea rows={9} value={promptText} onChange={event => setPromptText(event.target.value)}/><button className="secondary-button" onClick={() => void copyPrompt()}><Copy size={14}/> Копировать запрос</button></div>}
        <p className="form-hint">Готовый запрос можно передать генератору изображений. В этой версии Story Studio хранит и организует референсы, но не генерирует картинки самостоятельно.</p>
      </div>
    </div>
  </section>;
}
