import { useMemo } from "react";
import { GitBranch, Clock3, ShieldAlert, CheckCircle2, AlertTriangle } from "lucide-react";
import type { StudioData, TimelineEvent, KnowledgeClaim } from "./types";

type Props = { data: StudioData; storyId: string | null; universeId: string; onDataChange: (next: StudioData | ((prev: StudioData) => StudioData)) => void };

export default function ContinuityDesk({ data, storyId, universeId, onDataChange }: Props) {
  const story = data.stories.find(item => item.id === storyId);
  const universes = (data.universes ?? []).filter(item => item.storyId === storyId);
  const active = universes.find(item => item.id === universeId);
  const events = useMemo(() => (data.timelineEvents ?? []).filter(item => item.storyId === storyId && (!item.universeId || item.universeId === universeId || item.universeId === active?.parentUniverseId)).sort((a,b) => (a.dateValue || "9999").localeCompare(b.dateValue || "9999")), [data.timelineEvents, storyId, universeId, active?.parentUniverseId]);
  const claims = (data.knowledgeClaims ?? []).filter(item => item.storyId === storyId && (!item.universeId || item.universeId === universeId || item.universeId === active?.parentUniverseId));
  const overrides = (data.universeOverrides ?? []).filter(item => item.universeId === universeId);
  const issues = useMemo(() => {
    const result: Array<{id:string; title:string; detail:string; kind:"warning"|"info"}> = [];
    const seen = new Map<string, TimelineEvent>();
    events.forEach(event => {
      if (event.datePrecision === "unknown" || !event.dateValue) return;
      const key = event.dateValue.trim().toLowerCase();
      const previous = seen.get(key);
      if (previous && previous.title !== event.title) result.push({id:event.id,title:"Несколько событий с одной датой",detail:previous.title + " · " + event.title + " — проверь, действительно ли они происходят одновременно.",kind:"info"});
      else seen.set(key,event);
      if (event.datePrecision === "range" && event.endDateValue && event.endDateValue < event.dateValue) result.push({id:event.id,title:"Некорректный диапазон события",detail:event.title + ": дата окончания раньше даты начала.",kind:"warning"});
    });
    claims.forEach(claim => {
      if (claim.subjectEntityId && !(data.characters.some(x=>x.id===claim.subjectEntityId) || (data.entities ?? []).some(x=>x.id===claim.subjectEntityId))) result.push({id:claim.id,title:"Утверждение с неизвестным субъектом",detail:claim.claim,kind:"warning"});
      if (claim.validFromEventId && !events.some(x=>x.id===claim.validFromEventId)) result.push({id:claim.id,title:"Не найдено событие получения знания",detail:claim.claim,kind:"info"});
    });
    (data.universeOverrides ?? []).filter(item => item.universeId === universeId && item.conflictStatus === "conflict").forEach(item => result.push({id:item.id,title:"Конфликт альтернативы",detail:"Для сущности " + item.entityId + " есть конфликт с базовой версией.",kind:"warning"}));
    return result;
  }, [events, claims, data.characters, data.entities, data.universeOverrides, universeId]);
  if (!storyId) return <div className="panel book-panel"><h3>Канон и непрерывность</h3><p>Выбери книгу.</p></div>;
  return <div className="continuity-desk">
    <div className="panel book-panel">
      <div className="panel-heading"><div><h3><GitBranch size={16}/> Модель времени и вселенные</h3><p>Проверяй правила причинности отдельно для каждой книги.</p></div></div>
      <label className="field"><span>Как работает время в этой книге?</span><select value={story?.timeModel ?? "mixed"} onChange={event => onDataChange(prev => ({...prev,stories:prev.stories.map(item=>item.id===storyId?{...item,timeModel:event.target.value as NonNullable<typeof item.timeModel>}:item)}))}><option value="immutablePast">Прошлое неизменно</option><option value="mutableFuture">Прошлое можно изменить, будущее переписывается</option><option value="branching">Изменения создают временные ветви</option><option value="mixed">Смешанная модель с исключениями</option></select></label>
      <div className="continuity-universes">{universes.map(universe=><div className={universe.id===universeId?"selected":""} key={universe.id}><b>{universe.name}</b><small>{universe.kind==="canon"?"Канон":"Альтернативная вселенная"}{universe.parentUniverseId?" · наследует базовую версию":""}</small><span>{(data.universeOverrides??[]).filter(item=>item.universeId===universe.id).length} записей переопределения</span></div>)}</div>
      <p className="form-hint">Полноценные сравнение и перенос изменений между вселенными остаются в существующем редакторе канона. Здесь собраны правила времени и диагностика непрерывности.</p>
    </div>
    <div className="panel book-panel">
      <div className="panel-heading"><div><h3><Clock3 size={16}/> Лента хронологии</h3><p>{events.length} событий в текущей вселенной и её базовой версии.</p></div></div>
      <div className="continuity-event-list">{events.map(event=><div key={event.id}><span>{event.dateValue || "Дата неизвестна"}{event.datePrecision==="approximate"?" · примерно":""}{event.datePrecision==="range"&&event.endDateValue?" — "+event.endDateValue:""}</span><b>{event.title}</b><small>{event.description}</small></div>)}</div>
      {!events.length&&<p className="form-hint">Событий пока нет. Добавляй их в редакторе хронологии.</p>}
    </div>
    <div className="panel book-panel">
      <div className="panel-heading"><div><h3><ShieldAlert size={16}/> Секреты и непрерывность знаний</h3><p>{claims.length} утверждений и состояний знания.</p></div><span className="memory-status">{claims.filter(item=>item.readerDisclosure==="hidden").length} скрыто от читателя</span></div>
      {claims.map((claim:KnowledgeClaim)=><div className="continuity-claim" key={claim.id}><b>{claim.claim}</b><small>{claim.truthStatus==="authorTruth"?"Объективная правда":claim.truthStatus==="belief"?"Убеждение":claim.truthStatus==="false"?"Ложное убеждение":claim.truthStatus==="suspected"?"Подозрение":"Неизвестно"} · {claim.readerDisclosure==="hidden"?"Скрыто":claim.readerDisclosure==="hinted"?"Намёки":"Раскрыто"}</small></div>)}
      {!claims.length&&<p className="form-hint">Утверждения и знания персонажей настраиваются в разделе «Память и правила ИИ» → «Знания и секреты».</p>}
    </div>
    <div className="panel book-panel">
      <div className="panel-heading"><div><h3><AlertTriangle size={16}/> Проверка связности</h3><p>Автоматические проверки структуры дат, ссылок и конфликтов альтернатив.</p></div><span className="memory-status">{issues.length} замечаний</span></div>
      {issues.map(issue=><div className="continuity-issue" key={issue.id}><AlertTriangle size={14}/><span><b>{issue.title}</b><small>{issue.detail}</small></span></div>)}
      {!issues.length&&<div className="continuity-issue"><CheckCircle2 size={16}/><span><b>Явных проблем не найдено</b><small>Это базовые структурные проверки, а не доказательство полной логической непротиворечивости сюжета.</small></span></div>}
    </div>
  </div>;
}
