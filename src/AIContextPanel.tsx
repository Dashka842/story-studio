import { useMemo, useState } from "react";
import { Search, Check } from "lucide-react";
import type { StudioData } from "./types";
import { collectContextMaterials, scoreContextMaterial, selectContextMaterials } from "./aiContext";

type Props = { data: StudioData; storyId: string | null; universeId: string; selectedIds: string[]; onChange: (ids: string[]) => void };

export default function AIContextPanel({ data, storyId, universeId, selectedIds, onChange }: Props) {
  const [query, setQuery] = useState("");
  const materials = useMemo(() => storyId ? collectContextMaterials(data, storyId, universeId) : [], [data, storyId, universeId]);
  const ranked = useMemo(() => materials.map(item => ({...item, score: scoreContextMaterial(item, query)})).filter(item => !query.trim() || item.score > 0 || selectedIds.includes(item.id)).sort((a,b) => b.score-a.score), [materials, query, selectedIds]);
  const preview = useMemo(() => selectContextMaterials(materials, query, selectedIds, 24), [materials, query, selectedIds]);
  if (!storyId) return <div className="panel book-panel"><h3>Контекст книги</h3><p>Сначала выбери книгу, чтобы настроить поиск и состав контекста.</p></div>;
  return <div className="ai-context-workspace">
    <div className="panel book-panel">
      <div className="panel-heading"><div><h3>Гибридный поиск по книге</h3><p>Поиск по названиям и содержимому персонажей, сцен, заметок, энциклопедии, событий и памяти.</p></div></div>
      <label className="ai-context-search"><Search size={16}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Например: Александр, катастрофа, первая встреча…"/></label>
      <div className="ai-context-controls"><span>{materials.length} материалов · {selectedIds.length ? selectedIds.length + " закреплено вручную" : "автоматический подбор"}</span><button className="text-button" onClick={() => onChange([])}>Сбросить выбор</button></div>
      <div className="ai-context-results">{ranked.slice(0,60).map(item => <label className="ai-context-result" key={item.id}>
        <input type="checkbox" checked={selectedIds.includes(item.id)} onChange={event => onChange(event.target.checked ? [...selectedIds,item.id] : selectedIds.filter(id => id !== item.id))}/>
        <span><b>{item.title}</b><small>{item.type}{item.score ? " · релевантность " + item.score : ""}</small><em>{item.text.slice(0,150)}{item.text.length>150?"…":""}</em></span>
      </label>)}
      {!ranked.length && <p className="form-hint">Ничего не найдено. Попробуй другие слова.</p>}</div>
      <p className="form-hint">Если ничего не отмечено, система автоматически подберёт до 24 наиболее релевантных материалов под текущий запрос. Если отмечены материалы, ИИ получит только выбранные.</p>
    </div>
    <div className="panel book-panel">
      <div className="panel-heading"><div><h3>Предпросмотр контекста</h3><p>Примерный набор источников для введённой фразы. В чате релевантность дополнительно рассчитывается по фактическому сообщению.</p></div><span className="memory-status">{preview.length} источников</span></div>
      {preview.map(item => <div className="ai-context-preview" key={item.id}><Check size={14}/><span><b>{item.title}</b><small>{item.type}</small></span></div>)}
      {!preview.length && <p className="form-hint">Введи запрос для предварительного подбора или выбери материалы вручную.</p>}
    </div>
  </div>;
}
