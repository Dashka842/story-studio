import { useMemo, useRef, useState } from "react";
import { AlertTriangle, Bot, ChevronDown, ChevronRight, CirclePlus, GitBranch, Plus, Search, ShieldCheck, Sparkles, Target, ZoomIn, ZoomOut } from "lucide-react";
import type { MaterialRevision, PlotChoice, PlotScene, PlotVariable, TextComment } from "./types";
import "./PlotGraph.css";

type Props = {
  storyId: string;
  scenes: PlotScene[];
  choices: PlotChoice[];
  variables: PlotVariable[];
  onNewScene: () => void;
  onEditScene: (scene: PlotScene) => void;
  onNewChoice: (sceneId: string) => void;
  onEditChoice: (sceneId: string, choice: PlotChoice) => void;
  onUpdateScene: (scene: PlotScene) => void;
  onAskAI: (sceneId?: string) => void;
  comments: TextComment[];
  revisions: MaterialRevision[];
};

const NODE_W = 270;
const NODE_H = 142;
const GAP_X = 150;
const GAP_Y = 58;

export default function PlotGraph({ storyId, scenes, choices, variables, onNewScene, onEditScene, onNewChoice, onEditChoice, onUpdateScene, onAskAI, comments, revisions }: Props) {
  const activeScenes = useMemo(() => scenes.filter(scene => scene.storyId === storyId && scene.status !== "archived").sort((a,b) => a.order-b.order), [scenes, storyId]);
  const sceneMap = useMemo(() => new Map(activeScenes.map(scene => [scene.id, scene])), [activeScenes]);
  const activeChoices = useMemo(() => choices.filter(choice => sceneMap.has(choice.sceneId)), [choices, sceneMap]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [collapsedChapters, setCollapsedChapters] = useState<string[]>([]);
  const [showAudit, setShowAudit] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [search, setSearch] = useState("");
  const [dragging, setDragging] = useState<{id:string; startX:number; startY:number; originX:number; originY:number} | null>(null);
  const [draftPositions, setDraftPositions] = useState<Record<string,{x:number;y:number}>>({});
  const canvasRef = useRef<HTMLDivElement>(null);

  const chapters = useMemo(() => {
    const groups = new Map<string, PlotScene[]>();
    activeScenes.forEach(scene => {
      const chapter = scene.chapter?.trim() || "Без главы";
      groups.set(chapter, [...(groups.get(chapter) ?? []), scene]);
    });
    return [...groups.entries()];
  }, [activeScenes]);

  const positions = useMemo(() => {
    const result: Record<string,{x:number;y:number}> = {};
    let chapterIndex = 0;
    chapters.forEach(([chapter, items]) => {
      items.forEach((scene,index) => {
        const stored = scene.graphPosition;
        result[scene.id] = draftPositions[scene.id] ?? stored ?? { x: 90 + chapterIndex * (NODE_W + GAP_X), y: 105 + index * (NODE_H + GAP_Y) };
      });
      chapterIndex += Math.max(1, Math.ceil(items.length / 4));
    });
    return result;
  }, [chapters, draftPositions]);

  const audit = useMemo(() => {
    const issues: Array<{id:string;kind:"error"|"warning";title:string;detail:string;sceneId?:string}> = [];
    if (!activeScenes.length) return issues;
    const incoming = new Map(activeScenes.map(scene => [scene.id, 0]));
    const outgoing = new Map(activeScenes.map(scene => [scene.id, 0]));
    const root = activeScenes[0];
    const reachable = new Set<string>([root.id]);
    const queue = [root.id];
    activeChoices.forEach(choice => {
      if (choice.targetSceneId && incoming.has(choice.targetSceneId)) {
        incoming.set(choice.targetSceneId, (incoming.get(choice.targetSceneId) ?? 0) + 1);
        outgoing.set(choice.sceneId, (outgoing.get(choice.sceneId) ?? 0) + 1);
      } else if (!choice.targetSceneId) {
        issues.push({id:"target-"+choice.id,kind:"error",title:"У выбора нет перехода",detail:choice.label || "Без названия",sceneId:choice.sceneId});
      } else {
        issues.push({id:"missing-"+choice.id,kind:"error",title:"Переход ведёт в отсутствующую сцену",detail:choice.label,sceneId:choice.sceneId});
      }
      const directConditions = choice.conditions.filter((condition): condition is Extract<typeof condition,{path:string}> => "path" in condition);
      const byVariable = new Map<string, Array<{op:string;value:unknown}>>();
      directConditions.forEach(condition => {
        const key = condition.path.replace(/^variables\./,"");
        const variable = variables.find(item => item.key === key);
        if (!variable) issues.push({id:"condition-"+choice.id+"-"+key,kind:"error",title:"Условие использует неизвестную переменную",detail:key,sceneId:choice.sceneId});
        else if (["gt","gte","lt","lte"].includes(condition.op) && variable.valueType !== "number") issues.push({id:"condition-type-"+choice.id+"-"+key,kind:"error",title:"Числовое сравнение применяется не к числу",detail:key,sceneId:choice.sceneId});
        const list = byVariable.get(key) ?? [];
        list.push({op:condition.op,value:condition.value});
        byVariable.set(key,list);
      });
      byVariable.forEach((conditions,key) => {
        const equals = conditions.filter(item=>item.op==="eq");
        const notEquals = conditions.filter(item=>item.op==="neq");
        const conflictingEquals = equals.some((item,index)=>equals.slice(index+1).some(other=>other.value!==item.value));
        const excludedEquals = equals.some(item=>notEquals.some(other=>other.value===item.value));
        if(conflictingEquals||excludedEquals) issues.push({id:"contradiction-"+choice.id+"-"+key,kind:"error",title:"Противоречивые условия выбора",detail:key,sceneId:choice.sceneId});
      });
      choice.effects.forEach(effect => {
        const variable = variables.find(item => item.key === effect.variable);
        if (!variable) issues.push({id:"effect-"+choice.id+"-"+effect.variable,kind:"error",title:"Последствие меняет неизвестную переменную",detail:effect.variable,sceneId:choice.sceneId});
        else if ((["add","subtract"].includes(effect.operation) && variable.valueType !== "number") || (effect.operation==="toggle" && variable.valueType!=="boolean") || (["append","remove"].includes(effect.operation) && variable.valueType!=="text")) issues.push({id:"effect-type-"+choice.id+"-"+effect.variable,kind:"error",title:"Последствие не соответствует типу переменной",detail:effect.variable,sceneId:choice.sceneId});
      });
    });
    while(queue.length) {
      const current = queue.shift()!;
      activeChoices.filter(choice => choice.sceneId === current && choice.targetSceneId && incoming.has(choice.targetSceneId)).forEach(choice => {
        const target = choice.targetSceneId!;
        if (!reachable.has(target)) { reachable.add(target); queue.push(target); }
      });
    }
    const reachesEnding = new Set(activeScenes.filter(scene=>scene.isEnding).map(scene=>scene.id));
    const reverseQueue = [...reachesEnding];
    while(reverseQueue.length) {
      const target = reverseQueue.shift()!;
      activeChoices.filter(choice=>choice.targetSceneId===target).forEach(choice=>{
        if(!reachesEnding.has(choice.sceneId)){reachesEnding.add(choice.sceneId);reverseQueue.push(choice.sceneId);}
      });
    }
    if(!reachesEnding.has(root.id)) issues.push({id:"no-ending-path",kind:"warning",title:"Из начала истории нельзя достичь концовки",detail:"Проверь, ведут ли основные ветки к финалу.",sceneId:root.id});
    activeScenes.forEach(scene => {
      if (scene.id !== root.id && !reachable.has(scene.id)) issues.push({id:"unreachable-"+scene.id,kind:"error",title:"Сцена недостижима",detail:scene.title,sceneId:scene.id});
      if ((incoming.get(scene.id) ?? 0) === 0 && scene.id !== root.id) issues.push({id:"orphan-"+scene.id,kind:"warning",title:"Нет входящих переходов",detail:scene.title,sceneId:scene.id});
      if (!scene.isEnding && (outgoing.get(scene.id) ?? 0) === 0) issues.push({id:"deadend-"+scene.id,kind:"warning",title:"Ветка обрывается без концовки",detail:scene.title,sceneId:scene.id});
      if (!scene.isEnding && !reachesEnding.has(scene.id) && (outgoing.get(scene.id) ?? 0) > 0) issues.push({id:"no-ending-"+scene.id,kind:"warning",title:"Из сцены нет пути к концовке",detail:scene.title,sceneId:scene.id});
    });
    return issues;
  }, [activeScenes, activeChoices, variables]);

  const filteredScenes = activeScenes.filter(scene => !search.trim() || scene.title.toLocaleLowerCase("ru").includes(search.toLocaleLowerCase("ru")));
  const visibleIds = new Set(filteredScenes.filter(scene => !collapsedChapters.includes(scene.chapter?.trim() || "Без главы")).map(scene => scene.id));
  const selected = selectedId ? sceneMap.get(selectedId) : undefined;
  const maxX = Math.max(1200, ...Object.values(positions).map(p => p.x + NODE_W + 180));
  const maxY = Math.max(760, ...Object.values(positions).map(p => p.y + NODE_H + 100));

  function beginDrag(event: React.PointerEvent, scene: PlotScene) {
    if ((event.target as HTMLElement).closest("button")) return;
    const p = positions[scene.id] ?? {x:90,y:100};
    setSelectedId(scene.id);
    setDragging({id:scene.id,startX:event.clientX,startY:event.clientY,originX:p.x,originY:p.y});
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }
  function moveDrag(event: React.PointerEvent) {
    if (!dragging) return;
    setDraftPositions(current => ({...current,[dragging.id]:{
      x:Math.max(20,dragging.originX+(event.clientX-dragging.startX)/zoom),
      y:Math.max(20,dragging.originY+(event.clientY-dragging.startY)/zoom)
    }}));
  }
  function endDrag() {
    if (!dragging) return;
    const scene = sceneMap.get(dragging.id);
    const position = draftPositions[dragging.id];
    if (scene && position) onUpdateScene({...scene,graphPosition:{x:Math.round(position.x),y:Math.round(position.y)}});
    setDragging(null);
  }

  return <section className="plot-graph-studio">
    <header className="plot-graph-heading">
      <div><span className="plot-graph-eyebrow">АРХИТЕКТУРА ИСТОРИИ</span><h2>Древо сюжета</h2><p>Связывай сцены, строй ветки и проверяй логику интерактивной истории.</p></div>
      <div className="plot-graph-actions"><button className="secondary-button" onClick={()=>onAskAI(selected?.id)}><Sparkles size={15}/> Обсудить с ИИ</button><button className="primary-button" onClick={onNewScene}><Plus size={15}/> Новая сцена</button></div>
    </header>
    <div className="plot-graph-toolbar">
      <label className="plot-graph-search"><Search size={15}/><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Найти сцену…"/></label>
      <div className="plot-graph-legend"><span><i className="normal"/> Сцена</span><span><i className="ending"/> Концовка</span><span><i className="broken"/> Проблема</span></div>
      <div className="plot-graph-zoom"><button title="Уменьшить" onClick={()=>setZoom(value=>Math.max(.55,value-.1))}><ZoomOut size={15}/></button><span>{Math.round(zoom*100)}%</span><button title="Увеличить" onClick={()=>setZoom(value=>Math.min(1.35,value+.1))}><ZoomIn size={15}/></button></div>
    </div>
    {!activeScenes.length ? <div className="plot-graph-empty"><GitBranch size={30}/><h3>Древо пока пустое</h3><p>Создай первую сцену — она станет отправной точкой истории.</p><button className="primary-button" onClick={onNewScene}><Plus size={15}/> Создать первую сцену</button></div> : <>
      <div className="plot-graph-chapters">{chapters.map(([chapter,items])=><button key={chapter} className={collapsedChapters.includes(chapter)?"collapsed":""} onClick={()=>setCollapsedChapters(current=>current.includes(chapter)?current.filter(item=>item!==chapter):[...current,chapter])}>{collapsedChapters.includes(chapter)?<ChevronRight size={14}/>:<ChevronDown size={14}/>}<span>{chapter}</span><small>{items.length}</small></button>)}</div>
      <div className="plot-graph-canvas-viewport" ref={canvasRef}>
        <div className="plot-graph-canvas" style={{width:maxX,height:maxY,transform:`scale(${zoom})`}}>
          <svg className="plot-graph-edges" width={maxX} height={maxY}>
            <defs><marker id="plot-arrow" markerWidth="9" markerHeight="9" refX="8" refY="4" orient="auto"><path d="M0,0 L8,4 L0,8" fill="#9b86df"/></marker></defs>
            {activeChoices.filter(choice=>choice.targetSceneId&&visibleIds.has(choice.sceneId)&&visibleIds.has(choice.targetSceneId)).map(choice=>{
              const from=positions[choice.sceneId],to=positions[choice.targetSceneId!];if(!from||!to)return null;
              const x1=from.x+NODE_W,y1=from.y+NODE_H/2,x2=to.x,y2=to.y+NODE_H/2,mid=(x1+x2)/2;
              const label=[choice.label,choice.conditions.length?`Условий: ${choice.conditions.length}`:"",choice.effects.length?`Последствий: ${choice.effects.length}`:""].filter(Boolean).join(" · ");
              return <g key={choice.id} className="plot-graph-edge" role="button" tabIndex={0} aria-label={`Редактировать переход: ${choice.label}`} onClick={()=>onEditChoice(choice.sceneId,choice)} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();onEditChoice(choice.sceneId,choice);}}}><path d={`M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`} fill="none" stroke="#9582d0" strokeWidth="2" markerEnd="url(#plot-arrow)"/><path d={`M ${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`} fill="none" stroke="transparent" strokeWidth="18" className="plot-graph-edge-hit"/><text x={mid} y={(y1+y2)/2-9} className="plot-graph-edge-label">{label.length>64?label.slice(0,61)+"…":label}</text></g>;
            })}
          </svg>
          {activeScenes.filter(scene=>visibleIds.has(scene.id)).map(scene=>{
            const p=positions[scene.id]??{x:0,y:0};
            const outgoing=activeChoices.filter(choice=>choice.sceneId===scene.id);
            const issues=audit.filter(item=>item.sceneId===scene.id);
            return <article key={scene.id} role="button" tabIndex={0} aria-label={`Выбрать сцену ${scene.title}`} onDoubleClick={()=>onEditScene(scene)} onKeyDown={event=>{if(event.key==="Enter"){event.preventDefault();onEditScene(scene);}}} className={`plot-graph-node ${scene.isEnding?"is-ending":""} ${selectedId===scene.id?"is-selected":""} ${issues.some(item=>item.kind==="error")?"has-error":""}`} style={{left:p.x,top:p.y,width:NODE_W,minHeight:NODE_H}} onPointerDown={event=>beginDrag(event,scene)} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
              <div className="plot-graph-node-top"><span>{scene.chapter||"Без главы"}</span>{scene.isEnding&&<b>КОНЦОВКА</b>}</div>
              <h3>{scene.title}</h3><p>{scene.body?.replace(/\s+/g," ").slice(0,112)||"Текст сцены пока не добавлен."}{scene.body?.length>112?"…":""}</p>
              <div className="plot-graph-node-bottom"><span>{outgoing.length} переходов</span><div><button title="Добавить выбор" onClick={()=>onNewChoice(scene.id)}><CirclePlus size={14}/></button><button title="Открыть сцену" onClick={()=>onEditScene(scene)}><ChevronRight size={15}/></button></div></div>
              {issues.length>0&&<span className="plot-graph-node-warning" title={issues.map(item=>item.title).join("; ")}><AlertTriangle size={13}/>{issues.length}</span>}
            </article>;
          })}
        </div>
      </div>
      <div className="plot-graph-inspector">
        {selected ? <><div><small>ВЫБРАННАЯ СЦЕНА</small><h3>{selected.title}</h3><p>{selected.chapter||"Без главы"} · {selected.isEnding?"Концовка":selected.status==="ready"?"Готово":"Черновик"}</p><p className="plot-graph-inspector-body">{selected.body?.trim()||"Текст сцены пока не написан."}</p></div><div className="plot-graph-inspector-links"><strong>Входящие переходы</strong>{activeChoices.filter(choice=>choice.targetSceneId===selected.id).map(choice=><button key={choice.id} onClick={()=>onEditChoice(choice.sceneId,choice)}><b>{choice.label||"Без названия"}</b><span>← {sceneMap.get(choice.sceneId)?.title??"Неизвестная сцена"}</span></button>)}{!activeChoices.some(choice=>choice.targetSceneId===selected.id)&&<small>Пока нет входящих переходов.</small>}<strong>Исходящие переходы</strong>{activeChoices.filter(choice=>choice.sceneId===selected.id).map(choice=><button key={choice.id} onClick={()=>onEditChoice(selected.id,choice)}><b>{choice.label||"Без названия"}</b><span>→ {sceneMap.get(choice.targetSceneId??"")?.title??"Переход не задан"}</span><small>{choice.conditions.length?`${choice.conditions.length} условий`: "Без условий"} · {choice.effects.length?`${choice.effects.length} последствий`:"Без последствий"}</small></button>)}<button className="plot-graph-add-choice" onClick={()=>onNewChoice(selected.id)}><Plus size={14}/> Добавить выбор</button></div><div className="plot-graph-inspector-meta"><div><strong>Комментарии · {comments.filter(comment=>comment.sceneId===selected.id).length}</strong>{comments.filter(comment=>comment.sceneId===selected.id).slice(-3).map(comment=><p key={comment.id}><span>{comment.status==="open"?"Открыт":comment.status==="resolved"?"Решён":"Отклонён"}:</span> {comment.body}</p>)}{!comments.some(comment=>comment.sceneId===selected.id)&&<small>Комментариев к сцене пока нет.</small>}</div><div><strong>История · {revisions.filter(revision=>revision.collection==="scenes"&&revision.recordId===selected.id).length} изменений</strong>{revisions.filter(revision=>revision.collection==="scenes"&&revision.recordId===selected.id).slice(-3).reverse().map(revision=><p key={revision.id}>{revision.reason||"Изменение сцены"} · {new Date(revision.createdAt).toLocaleString("ru-RU")}</p>)}</div></div><div className="plot-graph-inspector-actions"><button className="secondary-button" onClick={()=>onAskAI(selected.id)}><Sparkles size={14}/> Обсудить с ИИ</button><button className="primary-button" onClick={()=>onEditScene(selected)}>Открыть редактор сцены</button></div></> : <p>Выбери узел на поле, чтобы увидеть его текст и входящие/исходящие переходы.</p>}
      </div>
      <section className="plot-graph-audit">
        <button className="plot-graph-audit-toggle" onClick={()=>setShowAudit(value=>!value)}>{showAudit?<ChevronDown size={16}/>:<ChevronRight size={16}/>}<span><ShieldCheck size={16}/> Проверка структуры</span><b className={audit.some(item=>item.kind==="error")?"has-errors":""}>{audit.length?audit.length+" замечаний":"Проблем не найдено"}</b></button>
        {showAudit&&<div className="plot-graph-audit-list">{audit.length?audit.map(item=><button key={item.id} className={item.kind} onClick={()=>{if(item.sceneId)setSelectedId(item.sceneId);}}><AlertTriangle size={14}/><span><b>{item.title}</b><small>{item.detail}</small></span></button>):<p>Переходы, достижимость сцен и переменные выглядят согласованно.</p>}</div>}
      </section>
      <p className="plot-graph-footnote">Перетаскивай узлы мышью, чтобы расположить ветки удобнее. Позиции сохраняются в сценах. Стартовой считается сцена с наименьшим порядковым номером.</p>
    </>}
  </section>;
}
